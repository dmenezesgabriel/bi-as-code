# ADR-0062 — A static page ships build-time query snapshots and hydrates DuckDB on interaction

Status: proposed
Date: 2026-12-27
Amends: [ADR-0057](0057-a-page-loads-duckdb-and-charts-only-when-it-uses-them.md)
Relates to: [ADR-0005](0005-queries-run-client-side-in-duckdb-wasm.md), [ADR-0017](0017-a-data-loader-ships-only-its-output.md), [ADR-0045](0045-a-remote-source-is-attached-read-only-in-the-browser.md), [ADR-0049](0049-bundled-duckdb-extensions-load-from-the-sites-origin.md)

## Context

After ADR-0057, a page with SQL still downloads the pinned DuckDB-WASM
engine, its worker and the bundled extensions on first view, even when the
reader only looks at the default unfiltered state. Measured on the built
shipped projects in the codespace (2026-12-27, 4 cores, Chromium 1.65,
logging proxy capturing worker fetches):

| Page (medians of 3 interleaved runs)         | Master requests / bytes / ready | Snapshots requests / bytes / ready | JS heap master → snapshots |
| -------------------------------------------- | ------------------------------- | ---------------------------------- | -------------------------- |
| docs `components/candlestick-chart`          | 20 / 39,466,049 B / 2,451.5 ms  | 12 / 732,106 B / 1,205.9 ms        | 15.3 → 13.9 MB             |
| docs `components/bar-chart`                  | 21 / 39,481,598 B / 2,312.2 ms  | 12 / 733,964 B / 890.2 ms          | 21.5 → 17.3 MB             |
| docs `crossfilter/how-cross-filtering-works` | 20 / 39,467,684 B / 2,184.7 ms  | 12 / 731,235 B / 621.6 ms          | 14.7 → 12.3 MB             |
| example `quarterly-review`                   | 34 / 40,272,646 B / 3,391.1 ms  | 12 / 726,715 B / 1,731.8 ms        | 14.5 → 14.7 MB             |

Of the master transfer on each page, 34.24 MB is the wasm module, 4.25 MB the
bundled extensions, plus the worker and data files. The build already knows
the project's data files (`data/` and data-loader outputs, ADR-0017) and the
exact SQL blocks each page runs (`src/engine/page-sql-blocks.ts`), and the
browser's own DuckDB-WASM node blocking bindings can execute that SQL at build
time with the same casts (`DUCKDB_QUERY_CASTS`) and row conversion as the
browser (`src/engine/node-query-engine.ts`, proven by the web integration
fixture). The question is whether a built page can show its widgets from
results computed at build time and boot the engine only when the reader
interacts, without changing what any page shows or can do.

## Decision drivers

- A reader who only looks at a page should not pay ~39 MB and 1.2–1.6 s of
  DuckDB boot before seeing its widgets.
- The static build has no server (ADR-0005) and one SQL dialect: snapshots
  must come from the same DuckDB-WASM version and casts, not a second engine.
- Remote sources (ADR-0045) and non-deterministic SQL must never be baked into
  a public bundle; a snapshot must be byte-for-byte what a live query returns
  or the page must stay live.
- No visual change: same DOM, same cells (including `Date`), same first view.
- The first interaction must not silently hang or blank the page, and must not
  reset unchanged widgets to loading.

## Options considered

| Option                                                                       | Pro                                                                                | Con                                                                                                                                                                                               |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build-time snapshots embedded in each page chunk, lazy DuckDB on interaction | No extra request, no server, same engine, ~98% less first-view transfer (measured) | ~1.6 s one-time cold DuckDB boot on first interaction (measured below); only static blocks qualify                                                                                                |
| Snapshot everything, including params/remote/system SQL                      | More pages covered                                                                 | Bakes stale remote data/credentials into the bundle; `now()`/`random()` diverge from live; violates ADR-0045's read-only attach model                                                             |
| Serve JSON snapshots as separate HTTP files                                  | Page chunk stays small                                                             | Extra requests, base-path/CORS handling, cache invalidation; a 1–2 KB block is cheaper inline                                                                                                     |
| Arrow IPC base64 in the page chunk                                           | Columnar                                                                           | Measured 2.07× larger (8,984 B vs 4,347 B on the three target pages) and 3–22× slower to decode, and it pulls `apache-arrow` decode into a page chunk that today stays outside the Arrow boundary |
| Warm DuckDB on page idle                                                     | First interaction fast                                                             | Pays the 38.7 MB and worker RAM for every read-only visitor, erasing the transfer win                                                                                                             |
| Client-side `requestIdleCallback` fetch of the engine                        | Smooth interaction                                                                 | Same as above; not the default                                                                                                                                                                    |
| Truncate large results to a cap                                              | Simple                                                                             | Changes what the page shows; a capped page must stay live instead                                                                                                                                 |
| A server or build-time API endpoint                                          | No browser engine                                                                  | Contradicts ADR-0005's static, single-dialect decision                                                                                                                                            |

## Decision

- **Eligibility is conservative and page-wide.** `src/engine/page-sql-blocks.ts`
  marks blocks consumed only by an aggregate `<Histogram>` as `aggregateOnly`
  the same way the compiler does, and `src/engine/query-snapshots.ts` plans a
  page only when every `sqlBlocks` entry has no `{{…}}` template tokens, reads
  only local `data/…csv` files (or `.biac/cache/data/…csv` loader outputs that
  the build ships), contains no non-deterministic, remote/file-reading or
  session/DDL SQL, is not `aggregateOnly`, and returns at most 2,000 rows and
  256 KB encoded per block (512 KB per page). The plan
  runs in `buildStart` after `runDataLoaders` (`src/engine/build-output-plugin.ts`)
  and opens the node engine only on first qualifying page; dev builds never
  snapshot. A page that fails any check stays on the live DuckDB path
  unchanged.
- **Snapshots are the exact browser cells.** `src/contract/query-snapshots.ts`
  defines the tagged-cell wire format (`Date` → `["$d", ms]`, non-finite
  numbers, bigints, lists, structs, binary) shared by encoder and decoder.
  Each block stores `{ sql, params, rows }`; `src/engine/page-transform-plugin.ts`
  appends `export const initialSnapshots = …` to the page module only when
  the compiled block set matches the plan exactly. The manifest row carries
  `querySnapshots: true` (`src/contract/manifest.ts`, `src/engine/manifest-module.ts`)
  so `src/web/src/features/pages/page-router.tsx` skips `warmTables`.
- **The registry seeds from snapshots and hydrates live on demand.**
  `src/web/src/features/pages/query-snapshot-state.ts` seeds blocks whose
  snapshot `(sql, params)` equals the current interpolated query as
  `success`, and `QueryRegistryProvider` leaves table registration disabled
  while every block matches. `QuerySource.activate()` is called on the first
  mismatch (URL param, language, initial filter value) or by a filtered
  consumer with a non-empty predicate (`useFilteredQueryClient`,
  `useFilteredQueryColumns`, aggregate-only base queries). Once live, the
  latch stays live; `seedSnapshotRuns` marks still-matching blocks settled so
  activation for one filter never blanks the others. Filtered consumers
  subscribe to their declared selections even before live registration, so a
  cross-filter publish on a snapshot page re-renders its consumers, exposes
  the predicate and triggers hydration (covered by
  `use-filtered-query-rows.unit.test.tsx`).
- **First interaction warms on intent.** `src/web/src/features/data/warm-on-intent.ts`
  starts live hydration on the first `pointerover`, `pointerdown`, `touchstart`
  or `focusin` over an interactive widget — form controls and ARIA roles, plus
  chart frames marked `data-warm-intent` when bound to a filter or
  `select="crossfilter"` and filter-bound tables. It fires once per page via
  `QueryRegistryProvider`, never on load or idle, so a read-only visit keeps
  the deferred transfer. A click before boot settles still applies: filtered
  consumers subscribe to selections before hydration and the registry runs
  their query once registration resolves (unit-tested).

## Consequences

- On the four measured pages, first-view transfer drops 53.8–55.4× (98.1–98.2%),
  requests drop 40–65%, all-widgets-ready drops 1.96–3.51×, and page JS heap
  drops 0–19%. Transfer savings equal the deferred wasm + extensions + worker +
  data; worker/wasm memory is outside the page JS heap, so heap numbers are
  smaller than total browser RAM savings.
- All 24 A/B viewport screenshots (4 pages × A/B × 3 runs) are byte-identical
  (0 differing pixels), with zero console errors.
- **Intent warming does not meet a 0.3 s interaction budget at an 800 ms hover
  dwell in this prototype.** Interleaved codespace A/B (3 runs each, pointer
  hover then dwell, timer from click):
  - docs `bar-chart` (Island → Biscoe): zero dwell 293.8 → 1,959.7 ms;
    300 ms dwell 252.7 → 1,427.5 ms; 800 ms dwell 253.9 → 885.9 ms;
    keyboard focus + 800 ms dwell 226.1 → 827.1 ms.
  - example `quarterly-review` (combo click → table row): zero dwell
    72.0 → 1,831.0 ms; 300 ms dwell 46.3 → 1,307.1 ms; 800 ms dwell
    60.0 → 797.0 ms.
  - docs `crossfilter/how-cross-filtering-works` (Adelie bar → table rows,
    measured in the laptop devjob fallback after the shared codespace was
    locked for more than 30 minutes; same build and scripts): zero dwell
    64.8 → 1,582.7 ms; 300 ms dwell 46.2 → 1,841.7 ms (noisy); 800 ms dwell
    46.9 → 861.7 ms (median of 3).
    The 800 ms dwell still leaves ~0.6–0.8 s over master, because DuckDB-WASM
    instantiate + extension load + query costs ~1.4–1.6 s cold. Warming cuts the
    cold interaction roughly in half and never warms on load/idle, but it fails
    the stated 0.3 s ship condition. It needs an accepted larger budget, lazy
    extension loading, or a different warm trigger before shipping.
- A cold first interaction still pays the one-time DuckDB boot (~38.7 MB;
  39.5 MB on the example including its declared source attach) unless intent
  warming finished during the dwell; subsequent interactions are live and
  fast. Deep-link params on a snapshot page boot after mount instead of
  overlapping the loader (the route loader does not inspect search params).
- Pages with `<Histogram>` (`aggregateOnly` blocks) are excluded during
  planning by the scanner's consumer marking, so their manifest row no longer
  claims snapshots and the route loader warms them as before. Pages whose
  filters have `initialValue`/`selectFirst` still activate live on mount and
  keep today's behavior; the full build should either snapshot that initial
  state or leave them on the warm path.
- Snapshots are recomputed every `biac build` after loaders; `biac dev` never
  snapshots and keeps live data-update re-registration. A stale snapshot
  requires redeploying the build, the same as static data files.
- The wire contract grew `src/contract/query-snapshots.ts` and
  `src/contract/duckdb-query-casts.ts`; the browser and build engine share one
  cast set so snapshot cells and live cells cannot drift.
- Exported widget modules should exclude snapshot bytes in the full build (the
  additive page-module export is not referenced by the widget runtime).
