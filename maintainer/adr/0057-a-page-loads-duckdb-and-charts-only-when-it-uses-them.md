# ADR-0057 — A page loads DuckDB and its charts only when it uses them

Status: accepted
Date: 2026-12-27
Amends: [ADR-0005](0005-queries-run-client-side-in-duckdb-wasm.md)
Amended by: [ADR-0059](0059-a-dev-save-rescans-only-the-changed-page-and-reuses-immutable-worker-bytes.md) — the dev-only query handler keeps Arrow lazy too
Amended by: [ADR-0062](0062-a-static-page-ships-build-time-query-snapshots-and-hydrates-duckdb-on-interaction.md) — a static page's default query results can ship in its module, so DuckDB boots on first interaction
Relates to: [ADR-0041](0041-the-browser-runs-on-promises-not-an-effect-runtime.md), [ADR-0047](0047-a-failed-route-chunk-reloads-once-before-showing-the-error-face.md)

## Context

Every page registered every project table and paid for the whole query engine, even when the page was prose. The manifest merged `biac.config.ts`'s `sql:` tables onto every route (`src/engine/manifest-module.ts`), so a prose page's route loader warmed DuckDB, fetched the ~34 MB wasm bundle, its worker and every bundled extension (`src/web/src/features/data/runtime.tsx`, `src/web/src/features/data/duckdb-live.ts`). The entry chunk also imported the chart library and every chart's option builder, so a route with no chart parsed and downloaded them too.

Measured in the built example and docs sites before this change (2026-12-26, GitHub Codespace `biac-perf-jqpwrwr7w9gc5pg6`, 4 cores, Chromium 1.65):

| Page / metric                                        | Before           | After            | Change          |
| ---------------------------------------------------- | ---------------- | ---------------- | --------------- |
| Example `nested/page` requests / transfer            | 17 / 38,462 KB   | 9 / 320 KB       | −47% / −99.2%   |
| Example `nested/page` H1 visible / task duration     | 325.1 / 222.1 ms | 229.3 / 154.8 ms | −29.5% / −30.3% |
| Docs `getting-started` requests / transfer           | 25 / 38,554 KB   | 10 / 395 KB      | −60% / −99.0%   |
| Docs `getting-started` JS heap / TBT                 | 9.4 MB / 51 ms   | 6.1 MB / 24 ms   | −35% / −53%     |
| Example `crossfilter-scale` worker result bytes      | 9,682,456 B      | 25,464 B         | −99.7%          |
| Example `crossfilter-scale` JS heap                  | 97.2 MB          | 14.2 MB          | −85.4%          |
| Example `crossfilter-scale` all-widgets-ready / TBT  | 3,197.5 / 477 ms | 2,626.5 / 138 ms | −17.9% / −71.1% |
| Docs `bar-chart` requests / `getComputedStyle` calls | 25 / 265         | 21 / 169         | −16% / −36.2%   |
| Example `orders-dashboard` resize calls              | 18               | 9                | −50%            |
| Example `orders-dashboard` requests / JS heap        | 32 / 19.5 MB     | 34 / 22.6 MB     | +6.3% / +15.9%  |

The chart token cache and same-size ResizeObserver check removed repeated token probes and refits; the lazy chart family chunk recovered the per-widget request regression (orders-dashboard 50→34 against an intermediate per-widget split, weekly-review 43→32, docs bar-chart 25→21). All eight final screenshot pairs and twelve earlier pairs were pixel-identical (0 differing pixels) with zero console errors.

## Decision drivers

- A prose page should not fetch, parse or boot the SQL engine or the chart library.
- A page that does use SQL still needs DuckDB ready before its widgets ask: the route loader's warm-up overlaps the page module's own load.
- A chart-heavy page must not pay one request per chart kind.
- Re-filtering a histogram must not ship raw rows to the main thread or repeat identical block queries.
- Live token edits (DevTools, agent preview) and theme flips must still reach mounted charts.

## Options considered

| Option                                                    | Pro                                                             | Con                                                                                         |
| --------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Register every project table on every route (before)      | The engine is always warm                                       | Prose pages download and parse DuckDB and extensions they never use                         |
| Route the manifest's table map per page from front matter | Small manifest change                                           | A page querying a config table from a fence still warms every config table                  |
| Filter the manifest tables to the block names a page uses | Prose pages warm nothing; SQL pages warm exactly what they read | The manifest regenerates when a page's SQL block names change, which can reload in dev      |
| Lazy-load each chart widget separately                    | The smallest first chunk                                        | One extra request per chart kind in a chart-heavy page (measured 32→50)                     |
| One shared lazy chart-family chunk                        | One request per page that draws a chart; prose routes none      | Every chart page fetches the complete chart family                                          |
| SQL-bin a histogram in the aggregate query                | Bound result rows and main-thread work                          | A histogram's unfiltered read is no longer a registry result; it runs its shaped query once |

## Decision

- `src/engine/page-sql-blocks.ts` scans a page's named SQL fences, referenced `/queries/` files, partials and project components without compiling MDX. `checkedManifestSource` (`src/engine/manifest-module.ts`) uses it so each manifest row's `sqlTables` is only the project/page tables the page's blocks name, and `resolvedSqlTables` on the compiled page carries the same set (`src/engine/compile-page.ts`). A prose page has no `sqlTables` in its manifest row, so the route loader does not call `warmTables`.
- `src/web/src/features/data/runtime.tsx` dynamic-imports `duckdb-live` on the first `warm`, query or table registration; `DuckDbProvider` and the shared service stay the same interface. A route whose blocks name tables still warms through its loader (`src/web/src/features/pages/page-router.tsx`).
- `src/web/src/features/pages/lazy-chart.tsx` wraps a dynamic import with a shared promise and a Suspense skeleton of the chart's own height. `chart-family.ts` re-exports every chart widget, `chart-family-loader.ts` holds the one shared import, and `mdx-components.tsx` maps the chart tags through it. Prose and chart-free routes import none of it.
- `src/engine/compile-page.ts` marks a block `aggregateOnly` when only `<Histogram>` consumes it (`remarkAggregateOnly`). `src/web/src/features/pages/query-registry.tsx` skips raw runs for those blocks, shares one query per identical `(sql, params)` key, and aborts runs only when no block still uses them; `use-filtered-query-rows.ts` runs the shaped histogram query once when no filter narrows.
- `use-chart-tokens.ts` caches each mode/paper/brand/probe-parent token set for one render batch (cleared in a microtask), bumps its epoch on a theme or paper flip, and keys on the page's brand stylesheet via `brand-css.tsx`. `echart.tsx` skips a ResizeObserver report whose size matches the chart's current box.

## Consequences

- A prose page's route never requests the wasm, worker, extensions or data files, and keeps the chart library out of its module graph; docs `getting-started` drops from 38.6 MB to 395 KB and example `nested/page` from 38.5 MB to 320 KB.
- SQL pages still load DuckDB and the shared chart-family chunk; example `orders-dashboard` adds two requests (32→34) and 3.1 MB of heap (19.5→22.6 MB) in exchange for half the resize calls and 38% fewer computed-style reads. Chart-heavy pages remain the main cost and future splitting should start there.
- The manifest now depends on page SQL block names: editing a page so it starts or stops naming a table invalidates the manifest and reloads the browser in dev (ADR-0009's content-only rule covers edits that leave the block set unchanged).
- A server-route page's first query waits for the lazy runtime chunk and module load; the route loader's warm-up hides that on pages whose blocks name tables, and a fake `db` in tests and stories bypasses it entirely.
- The histograms in the example crossfilter page keep the same rendered bars; worker result bytes drop 99.7% and main-thread heap 85.4%, while slider interaction time stays within noise (−5.5%).
- Exported widget modules remain one import with engine files under `/assets/` (ADR-0039); the slim registration removes chart families an export cannot mount.
