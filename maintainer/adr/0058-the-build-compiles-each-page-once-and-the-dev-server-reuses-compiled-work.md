# ADR-0058 — The build compiles each page once and the dev server reuses compiled work

Status: accepted
Date: 2026-12-27
Amends: [ADR-0038](0038-biac-build-fails-on-an-image-no-file-serves.md)
Amended by: [ADR-0059](0059-a-dev-save-rescans-only-the-changed-page-and-reuses-immutable-worker-bytes.md) — page scan caches and the immutable DuckDB worker
Relates to: [ADR-0009](0009-page-edits-hot-update-without-a-reload.md), [ADR-0039](0039-an-exported-widget-module-references-the-engines-files.md), [ADR-0040](0040-a-fence-is-highlighted-by-the-page-compile.md), [ADR-0049](0049-bundled-duckdb-extensions-load-from-the-sites-origin.md)

## Context

The build and the dev edit loop repeated expensive work per page and per save:

- `biac build` compiled every page in the SPA transform and again in `widgetExportsFromPages` for the exported widget modules; link and image checks each read and MDX-compiled every page in a separate pass; page discovery and component reads repeated per plugin; the extension tree was SHA-256 verified twice (once at verify, once at copy); and the widget-module build read and wrote the 34 MB wasm/worker files again even though the SPA build had just emitted the same bytes. Each exported widget module also imported the SPA's full ECharts registration instead of the one chart family it can mount.
- Under `biac dev`, a save that changed nothing still re-parsed MDX and highlighted every fence for each requested page; the search virtual module re-parsed the prose of all 72 docs pages after one page edit; and Vite's raw-file middleware served `node_modules` wasm and prebundled deps without an immutable cache header, so a warm reload revalidated and re-downloaded the 33 MB wasm on a SQL page.

Measured on the 4-core GitHub Codespace `biac-perf-jqpwrwr7w9gc5pg6` (2026-12-26):

| Metric                                            | Before                        | After                                                                   | Change       |
| ------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------- | ------------ |
| Example `biac build` wall (median of 3)           | 4.75 s                        | 4.11 s                                                                  | −13.5%       |
| Example build user CPU                            | 8.50 s                        | 7.17 s                                                                  | −15.6%       |
| Docs `biac build` wall (median of 3)              | 10.35 s                       | 7.20 s                                                                  | −30.4%       |
| Docs build user CPU                               | 16.36 s                       | 11.96 s                                                                 | −26.9%       |
| Example build passes (16 pages)                   | 2 compiles/page + 2 refs/page | 16 compiles, 16 refs, 1 discovery, 1 component read, 1 extension verify | single pass  |
| Docs build passes (72 pages)                      | 2 compiles/page + 2 refs/page | 72 compiles, 72 refs, 1 discovery, 1 component read, 1 extension verify | single pass  |
| Example `build/widgets/revenue-by-region.js`      | 1,911,318 B                   | 1,474,421 B                                                             | −22.9%       |
| Search module rebuild after one page edit         | 575.7 ms                      | 135.3 ms                                                                | −76.5%       |
| 10 no-op saves server CPU                         | 1.11 s                        | 0.67 s                                                                  | −39.6%       |
| 10 real edits server CPU                          | 1.64 s                        | 1.55 s                                                                  | −5.5%        |
| Docs markdown warm reload transfer / wasm request | 32.72 MB / 33,440 KB          | 0 MB / 0 B                                                              | −100%        |
| Docs `bar-chart` cold wasm `Cache-Control`        | no-cache                      | `public, max-age=31536000, immutable`                                   | header added |
| Dev HMR median / startup ready                    | 664.8 / 718 ms                | 658.3 / 717 ms                                                          | ~0%          |

Output equivalence on the example and docs builds: same file lists (example 72 files, docs 181 files), all files byte-identical except the SPA entry chunk hash and its HTML references; the example widget module shrinks by 436,897 B while referencing the same four engine assets. Integration tests for the static build and widget module pass (27/27), and the e2e static build suite passes (34/34).

## Decision drivers

- A build should compile each page once and parse each page's references once, not once per consumer.
- Exported widget modules must keep ADR-0039's contract (engine files under `/assets/`, one copy on disk) while shipping only the chart families they can mount.
- A dev save that changes no input should do no compile work; a real edit should recompile only the page whose inputs changed.
- Dev assets that cannot change without a server restart should be cached as immutable, while application source stays live.
- Verification must still happen before any write or listen; only the duplicate verification inside one build is removed.

## Options considered

| Option                                                                  | Pro                                                                          | Con                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Build journal records widget metadata from the transform                | One compile pass per page                                                    | Page order in errors follows transform order unless sorted by manifest route  |
| Two separate link and image checks (ADR-0038)                           | Independent collectors                                                       | Reads and parses every page twice for each build                              |
| One parse-only reference scan shared by both checks                     | One read and no MDX emit per page; checks still report links before images   | A single failure path must preserve both error shapes                         |
| Dev compile cache keyed by source and recorded file reads/lists         | No-op saves skip MDX and Shiki; one edited dependency recompiles its readers | Must track every query/partial/component read and translation use             |
| Dev search cache keyed by page markdown                                 | One page re-parsed per edit                                                  | A deleted page must be dropped from the cache                                 |
| Dev `Cache-Control: immutable` on node_modules wasm and prebundled deps | Warm reloads reuse bytes; HMR source stays live                              | A changed dependency file needs a dev restart or Vite's own re-optimization   |
| Verify the extension tree again when copying                            | Simpler copy path                                                            | Re-hashes 8.2 MB of the same bytes in one build                               |
| Verify once per build and copy without re-hashing                       | One SHA-256 pass per build                                                   | A source tree changed mid-build would not be re-verified until the next build |

## Decision

- **Single-pass page pipeline** (`src/engine/page-transform-plugin.ts`, `src/engine/page-pipeline-journal.ts`, `src/engine/build-output-plugin.ts`, `src/engine/widget-exports.ts`): the SPA transform compiles each page once and records its exported widgets, blocks, tables and layout in a build journal. `widgetExportsFromPages` reads that journal and sorts compiled pages by manifest route (`comparePageFiles` in `src/engine/discover-pages.ts`) so duplicate-export errors keep the manifest order. `projectContext.pages()` memoizes discovery for a build and re-discovers on each dev read (`src/engine/project-context.ts`), and component sources load once per build.
- **Reference checks** (`src/engine/build-reference-checks.ts`, `src/engine/page-reference-scan.ts`, `src/engine/page-references.ts`): one `scanPageReferences` pass per page feeds both `brokenLinksOfReferences` and `brokenImagesOfReferences`, reporting links before images. `pageReferences` parses and runs only the remark phases of MDX (`createProcessor` / `parse` / `run`) without rehype, recma or JS emit. This supersedes ADR-0038's separate `assertImagesResolve` call after `assertInternalLinksResolve`; both checks still run in `buildStart` before the loaders and leave no `build/` on failure.
- **Extensions** (`src/engine/duckdb-extensions.ts`): `buildStart` verifies the tree once and records the verified source directory; `writeBundle` copies it through `copyVerifiedDuckDBExtensions` without re-hashing. A tree found only at copy time still goes through `copyDuckDBExtensions` and its verification.
- **Widget modules** (`src/cli/commands/build.ts`, `src/web/src/features/widgets/charts/register-exported-charts.ts`): the SPA build records the emitted duckdb wasm/worker filenames (`captureEngineAssetsPlugin`), and the widget build resolves those imports to module-relative URLs instead of reading and writing the files again (`reuseEngineAssetsPlugin`). The widget build swaps `register-charts.ts` for the BarChart-only `register-exported-charts.ts` (`slimWidgetChartsPlugin`).
- **Dev edit loop**: `src/engine/page-compile-cache.ts` returns the previous `CompiledPage` when markdown, config, translations and every recorded query/partial/component read or listing are unchanged; `page-transform-plugin.ts` uses it only in dev. `src/engine/search-module.ts` caches each page's parsed prose by markdown and drops deleted pages; `virtual-modules-plugin.ts` shares it and passes the context's discovered pages. `src/engine/dev-cache-headers.ts` marks `/@fs/.../node_modules/*.wasm` and `/node_modules/.vite/deps/*.{js,mjs,css}` immutable on GET/HEAD only, leaving live `/src/` and page requests untouched.
- **Shared build fixtures** (`test/lib/temp-project.ts`, `test/lib/dev-server.ts`, `test/integration/static-build.integration.test.ts`, `test/e2e/static-build.e2e.test.ts`): read-only build assertions reuse one build per project, and `buildCli` stamps a source fingerprint so one `tsc` build serves every test file and the browser setup in a run.

## Consequences

- Example and docs builds are 13–30% faster with no output change beyond the SPA entry hash; every page compile, reference scan, discovery, component read and extension verification is counted once.
- Build errors for duplicate widget exports keep the manifest route order rather than transform order.
- Dev no-op saves and edits reuse compiled pages and search prose; a component or query edit invalidates only the pages that recorded reading it. The cache holds compiled pages in memory for the dev session, so a component directory created while the server runs still needs a page save or restart (the existing `components/` limit in the user docs).
- Dev warm reloads no longer re-download the wasm or prebundled dependencies; a dependency change still needs Vite's re-optimization or a server restart, and HMR for application source is unchanged.
- One verification pass per build means a tree modified between `buildStart` and `writeBundle` is not re-checked until the next build; the verified directory is cached for the whole build.
- The single-pass reference scan keeps ADR-0038's error shapes and ordering; `pageReferences` no longer runs MDX's emit stages, so a collection error still surfaces through the page transform on a broken page.
