# ADR-0062 — A static page ships build-time query snapshots and hydrates DuckDB on interaction

Status: accepted
Date: 2026-12-27
Amends: [ADR-0057](0057-a-page-loads-duckdb-and-charts-only-when-it-uses-them.md)
Relates to: [ADR-0005](0005-queries-run-client-side-in-duckdb-wasm.md), [ADR-0017](0017-a-data-loader-ships-only-its-output.md), [ADR-0045](0045-a-remote-source-is-attached-read-only-in-the-browser.md), [ADR-0049](0049-bundled-duckdb-extensions-load-from-the-sites-origin.md)

## Context

After ADR-0057, a page with SQL still downloads the pinned DuckDB-WASM
engine, its worker and the bundled extensions on first view, even when the
reader only looks at the default unfiltered state. Measured on the built
shipped projects in the codespace (2026-12-27, 4 cores, Chromium 1.65,
logging proxy capturing worker fetches):

| Page (medians of 3 interleaved runs) | Master requests / bytes | With snapshots requests / bytes | All-widgets-ready master → snapshots | JS heap master → snapshots |
| ------------------------------------ | ----------------------- | ------------------------------- | ------------------------------------ | -------------------------- |
| docs `components/candlestick-chart`  | 20 / 39,466,040 B       | 12 / 731,776 B                  | 2,356 → 1,201 ms                     | 15.2 → 13.9 MB             |
| docs `components/bar-chart`          | 21 / 39,481,589 B       | 12 / 733,634 B                  | 2,226 → 865 ms                       | 21.5 → 17.2 MB             |
| example `quarterly-review`           | 34 / 40,272,640 B       | 12 / 726,396 B                  | 3,291 → 1,704 ms                     | 14.5 → 14.7 MB             |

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

- **Eligibility is conservative and page-wide.** `src/engine/query-snapshots.ts`
  plans a page only when every `sqlBlocks` entry has no `{{…}}` template
  tokens, reads only local `data/…csv` files (or `.biac/cache/data/…csv`
  loader outputs that the build ships), contains no non-deterministic,
  remote/file-reading or session/DDL SQL, is not `aggregateOnly`, and returns
  at most 2,000 rows and 256 KB encoded per block (512 KB per page). The plan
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
- **First interaction is lazy by default.** A reader's first filter or
  crossfilter click boots DuckDB, shows the widget's normal pending face while
  it runs, and keeps other blocks on their snapshot rows. Measured on docs
  `bar-chart` (Island → Biscoe): master 193.4 ms, snapshot 1,669.6 ms,
  10 extra requests and 38,748,983 B after the click; on example
  `quarterly-review` (combo click → table row): master 60.7 ms, snapshot
  1,729.1 ms, 21 extra requests and 39,547,449 B. The full build adds
  intent-based warming (pointerenter/focusin on filters and crossfilterable
  charts) as a measured follow-up; idle warming is not the default.

## Consequences

- On the three measured pages, first-view transfer drops 53.8–55.4× (98.1–98.2%),
  requests drop 40–65%, all-widgets-ready drops 1.98–2.81×, and JS heap drops
  0–19%. Transfer savings equal the deferred wasm + extensions + worker +
  data; worker/wasm memory is outside the page JS heap, so heap numbers are
  smaller than total browser RAM savings.
- All 18 A/B screenshots (3 pages × light 1440×900 × 3 runs) are
  byte-identical (0 differing pixels), with zero console errors.
- A cold first interaction pays a one-time ~1.7 s DuckDB boot (~38.7 MB; 39.5 MB on the example including its declared source attach)
  unless intent warming has started it; subsequent interactions are live and
  fast. Deep-link params on a snapshot page currently boot after mount instead
  of overlapping the loader (the route loader does not inspect search params).
- Pages with `<Histogram>` (`aggregateOnly` blocks) are dropped at transform
  time when the manifest planner already marked them snapshotted (correct but
  loses the warm-up overlap); moving qualification to compiled blocks removes
  that mismatch. Pages whose filters have `initialValue`/`selectFirst` activate
  live on mount and keep today's behavior; the full build should detect them.
- Snapshots are recomputed every `biac build` after loaders; `biac dev` never
  snapshots and keeps live data-update re-registration. A stale snapshot
  requires redeploying the build, the same as static data files.
- The wire contract grew `src/contract/query-snapshots.ts` and
  `src/contract/duckdb-query-casts.ts`; the browser and build engine share one
  cast set so snapshot cells and live cells cannot drift.
- Exported widget modules should exclude snapshot bytes in the full build (the
  additive page-module export is not referenced by the widget runtime).
