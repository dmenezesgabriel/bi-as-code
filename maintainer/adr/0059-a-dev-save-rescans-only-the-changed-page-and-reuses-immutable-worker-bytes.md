# ADR-0059 — A dev save rescans only the changed page and reuses immutable worker bytes

Status: accepted
Date: 2026-12-27
Amends: [ADR-0057](0057-a-page-loads-duckdb-and-charts-only-when-it-uses-them.md), [ADR-0058](0058-the-build-compiles-each-page-once-and-the-dev-server-reuses-compiled-work.md)
Relates to: [ADR-0009](0009-page-edits-hot-update-without-a-reload.md)

## Context

On the merged lazy-engine tree (`04d4b630`), a dev page load was already much smaller than before round 1: a docs prose page was 374 requests / 12.78 MB and a chart page 501 requests / 65.23 MB cold, not 490 / 24.51 MB. The edit loop still had three avoidable costs:

- `manifestChanged` re-read and YAML-parsed every page's front-matter and re-parsed every page's MDX SQL fences on each page edit (72 docs pages), so ten no-op saves cost 2.73 s of server CPU and ten real edits 6.4 s, and HMR waited on the scan before swapping the page.
- Vite's JS transform middleware overwrote the immutable `Cache-Control` on the node_modules DuckDB worker with `no-cache`; a warm chart reload revalidated the 3.85 MB worker and two wasm import wrappers instead of using cached bytes.
- The dev-only `run_query` handler statically imported `limited-query` → `to-rows` → `apache-arrow`, so every prose page fetched the 1.6 MB Arrow dev prebundle even though the production build tree-shakes that dev-only branch.

Measured on the 4-core GitHub Codespace `biac-perf-jqpwrwr7w9gc5pg6` (2026-12-27), base `04d4b630` vs this branch, median (range) of 3 interleaved A/B runs:

| Metric (docs project)                       | Before                           | After                                     | Change               |
| ------------------------------------------- | -------------------------------- | ----------------------------------------- | -------------------- |
| Prose cold requests / transfer              | 374 / 12.78 MB                   | 371 / 11.16 MB                            | −0.8% / −12.7%       |
| Prose prebundled deps                       | 144 files / 9,603 KB             | 142 files / 7,951 KB                      | −2 files / −1,652 KB |
| Prose warm requests / transfer              | 230 / 0 MB                       | 229 / 0 MB                                | −1 request / same    |
| Prose H1 cold / warm                        | 2,637 / 742.5 ms                 | 2,616 / 720.7 ms                          | −0.8% / −2.9%        |
| Chart cold requests / transfer              | 501 / 65.23 MB                   | 501 / 65.18 MB                            | 0 / −0.1%            |
| Chart warm requests / transfer              | 341 / 32.72 MB                   | 336 / 32.72 MB                            | −5 requests / same   |
| Chart warm DuckDB worker requests           | 3 (304 revalidation, `no-cache`) | 0 (`public, max-age=31536000, immutable`) | −3                   |
| HMR median                                  | 966.7 ms (888–1,092)             | 549.9 ms (497–628)                        | −43.1%               |
| Search module rebuild after one page edit   | 495.5 ms                         | 95.3 ms                                   | −80.8%               |
| 10 no-op saves server CPU                   | 2.73 s                           | 0.41 s                                    | −85.0%               |
| 10 real edits server CPU                    | 6.40 s                           | 1.12 s                                    | −82.5%               |
| Server RSS after edits                      | 533.5 MB                         | 496.5 MB                                  | −6.9%                |
| Live-data refresh (`pages` `weekly-review`) | 1,157.5 ms                       | 1,075.2 ms                                | −7.1%                |
| Startup ready                               | 714.3 ms                         | 707.3 ms                                  | −1.0%                |

Chart cold H1/chart-ready medians were 1,441/3,634 ms before and 1,534/3,842 ms after; the ranges overlap (before chart-ready 3,573–3,894 ms, after 3,810–3,846 ms) and both graphs carry the same 501 requests / 157 prebundle files. Warm chart transfer stays 32.72 MB in both because the browser refetches the 33 MB wasm on a second page load in the same context; the worker fix removes the no-cache revalidations (worker and wasm wrappers 3+2 requests), not the wasm body. Every HMR probe survived, live-data probe survived, search output stayed byte-identical (3,080,691 B, marker present), and all pages reported 0 console errors.

## Decision drivers

- A one-page edit should rescan that page only; unchanged pages should not pay YAML or MDX parsing.
- A dev asset that cannot change without a server restart should stay cached across reloads, including the DuckDB worker, while application source stays live.
- A prose page should not fetch a prebundle that only a dev-only agent method uses.
- HMR, live-data refresh and dev MCP must keep working with no visual change.

## Options considered

| Option                                                                               | Pro                                                                                   | Con                                                                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Cache the manifest source keyed by the edited path only                              | Cheapest check                                                                        | Misses page adds/removes and edits to partials/queries/components                                |
| Cache page discovery and SQL blocks per file change stamp with recorded dependencies | Exact invalidation; pages that did not change or depend on a changed file are skipped | A cache entry validates its dependency stamps and component name set                             |
| Overwrite `Cache-Control` after Vite's transform middleware                          | One middleware                                                                        | Cannot hook after an internal middleware that ends the response                                  |
| Keep the immutable header through Vite's `setHeader` call for node_modules workers   | Header holds without bypassing Vite's transform; `/src` stays `no-cache`              | Wraps one response method for matched asset URLs                                                 |
| Dynamic-import `to-rows` inside `runLimitedQuery`                                    | Arrow leaves the prose entry graph in dev; build graph unchanged                      | The first `run_query` call loads Arrow lazily; chart cold readiness moves within its noise range |

## Decision

- **Page scan caches**: `src/engine/file-stamp.ts` keys a file by nanosecond mtime and byte size; `discoverPages` accepts a per-file `PageDiscoveryCache` (the glob still runs for adds/removes and deleted entries are pruned); `pageSqlBlocks` accepts a per-page cache whose entries record every dependency file read or found missing plus the component-name signature. `createPageScanCache()` shares both in `ProjectContext`; `manifestChanged` and `checkedManifestSource` use it, and `context.pages()` uses the discovery cache.
- **Worker cache header**: `src/engine/dev-cache-headers.ts` extends the immutable set to `/@fs/.../node_modules/**/*.worker.js` and pins `Cache-Control` by intercepting later `setHeader("Cache-Control", ...)` calls for matched GET/HEAD asset URLs, so Vite's JS transform cannot replace it with `no-cache`.
- **Lazy Arrow**: `src/web/src/features/data/limited-query.ts` dynamic-imports `to-rows` when a query result is decoded; the dev-only `run_query` handler no longer statically reaches `apache-arrow`.

## Consequences

- A one-page edit re-scans only the changed page and its recorded dependencies; page adds/removes, front-matter edits, SQL fence changes and partial/query/component edits still invalidate what they affect, including a newly added component matching a page tag.
- The dev edit loop is roughly 5× cheaper for real edits and no-op saves, HMR median drops by 43%, and a search module rebuild after an edit drops to 95 ms with byte-identical output.
- Warm chart reloads stop revalidating the DuckDB worker and wasm import wrappers; application `/src/` and page requests remain `no-cache` so HMR stays live.
- Prose pages no longer fetch the 1.6 MB Arrow dev prebundle; `run_query` still works because the first decoded result loads `to-rows` on demand. Chart pages still fetch Arrow through the DuckDB runtime, and the production build graph is unchanged.
