# ADR-0039 — An exported widget module references the engine's files, and `/assets/` carries the same grant

Status: accepted
Date: 2026-12-07

Supersedes [ADR-0028](0028-an-exported-widget-module-bundles-its-runtime.md).

## Context

`build/widgets/<name>.js` shipped as one 101,925,714 B file, 98% of it the two duckdb-wasm bundles and their workers inlined as `data:` URLs ([ADR-0028](0028-an-exported-widget-module-bundles-its-runtime.md)). A browser parses every one of those bytes at import before running an instruction, so the module's first paint cost the whole engine twice over — once on the wire, once in the parser — and a host copied 102 MB to serve a chart.

ADR-0028 named the alternative and deferred it: "Shrinking it means shipping the wasm as files under their own grant — a different decision, not this one." This is that decision.

The mechanism that inlines them is not `build.assetsInlineLimit`. Vite 8.3.6's asset plugin (`node_modules/vite/dist/node/chunks/node.js`, `shouldInline`) returns `true` for every asset whenever `build.lib` is set, before it reads the option — so a library build cannot be told to leave a file alone through configuration. The modifier `?no-inline` (`noInlineRE`, same file) is checked first and wins in every mode.

## Decision drivers

- A file a host fetches should be code plus its markup, not a transport for two wasm bundles.
- The engine is the same four files for every export, and the SPA build already emits them: one copy is enough.
- The embedding relationship is already one grant (`embed.dataOrigins`, [ADR-0027](0027-a-widget-module-is-importable-only-by-listed-data-origins.md)); a second path under the same list costs nothing to explain.
- An `import` is still one URL. The host adds a directory it already serves, not a dependency graph.

## Options considered

| Option                                                                      | Pro                                                                                     | Con                                                                                          |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Keep the all-in-one module (ADR-0028)                                       | One file and one grant, nothing for the host to serve                                   | 102 MB a host copies and a browser parses before the chart exists                            |
| `react`, `react-dom`, `echarts` as externals                                | −1.15% of the module (ADR-0028's measurement)                                           | Needs an import map at our pinned versions — a second interface for noise                    |
| Sibling assets under the same grant                                         | Module is 1.6 MB; engine fetched once per page as files; SPA and module share the bytes | The host must serve `build/assets/` beside `build/widgets/`; `/assets/` needs the CORS grant |
| Load the engine from a CDN (as Observable Framework does for its libraries) | No engine bytes of ours                                                                 | An external origin, a version to pin, and the offline/self-hosted case breaks                |

## Decision

The four engine imports in `src/web/src/features/data/bundles.ts` carry `?url&no-inline`, so a library build emits them as files and hands back a URL relative to the module (`new URL("../assets/duckdb-mvp-<hash>.wasm", import.meta.url)`). `buildWidgetModules` pins `assetFileNames: "assets/[name]-[hash][extname]"` so those files land under the same names the SPA build already emitted — same content, same hash, one copy on disk.

`biac preview` and `biac serve` answer `/assets/` with `dataCorsHeaders` for `embed.dataOrigins`, exactly as they answer `/data/` and `/widgets/` (`src/cli/commands/static-plugins.ts`, `previewCorsGrants`). A cross-origin module's wasm fetch and its worker script fetch — the worker starts from a blob URL because a cross-origin script cannot be a worker (`src/web/src/features/data/duckdb-live.ts`) — are the two requests that need it.

Measured on the example project, 2026-12-07:

|                                      | Before                          | After                                           |
| ------------------------------------ | ------------------------------- | ----------------------------------------------- |
| `build/widgets/revenue-by-region.js` | 101,925,714 B (gzip 25,349,462) | 1,629,130 B (gzip 436,680)                      |
| widget-module build step             | 9.19 s, 11.03 s                 | 2.81 s                                          |
| engine files under `build/assets/`   | 4 (SPA's own)                   | 4 — the module references those, no second copy |

## Consequences

- A host page needs one `import`, and the publishing origin serves `assets/`, `widgets/` and `data/` under the same listed origins. A host that copies only `widgets/*.js` gets a module whose engine 404s; the docs say to serve the build's `assets/` tree beside it.
- A static host that already sends the grant for `data/` and `widgets/` must send it for `assets/` too ([ADR-0025](0025-data-files-are-readable-cross-origin-only-by-listed-origins.md), [ADR-0027](0027-a-widget-module-is-importable-only-by-listed-data-origins.md)).
- Two exports in one project still share one engine, now as files the browser caches instead of base64 strings repeated per module.
- `?no-inline` is a Vite behaviour, not a stable plugin API: the modifier is documented ([Vite — Static Asset Handling](https://vite.dev/guide/assets)), and the fallback if it disappears is a small asset plugin in `src/web/vite.config.ts` that refuses to inline these four ids. The test `test/integration/widget-module.integration.test.ts` fails either way, which is the alarm.
