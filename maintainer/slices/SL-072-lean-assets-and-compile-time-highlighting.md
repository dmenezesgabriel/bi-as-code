# SL-072 — Lean assets: widget modules reference their engine, fences are highlighted before they ship, the entry chunk is small

Milestone: Phase 11 · State: open · Depends on: SL-071 · Closes: — (Phase 11 has no GAP ledger; the backlog row is the spec)

## Outcome

`biac build` writes a widget module small enough to serve (≤ 3 MB, not 102 MB), a `build/assets/` tree that carries no grammar the site never used (not 325 files of them), and an SPA entry chunk small enough to matter (≤ 350 kB raw); and a fence is already highlighted on the first paint instead of flashing plain and then fetching a grammar.

## Demo

1. `date +%s%N > /tmp/t0; bin/biac build; date +%s%N > /tmp/t1` — build wall time ≤ 3.5 s.
2. `ls build/assets | wc -l` — no Shiki grammar chunks (`cpp-*.js`, `emacs-lisp-*.js`, `wolfram-*.js` absent).
3. `ls -l build/widgets/revenue-by-region.js` — ≤ 3 MB, and `grep -c "application/wasm;base64" build/widgets/revenue-by-region.js` → 0.
4. `grep -o '\.\./assets/duckdb-[^"]*' build/widgets/revenue-by-region.js` — names files that exist under `build/assets/`, one copy each.
5. `bin/biac preview` → `/weekly-review` — chart draws; DevTools Network shows the wasm fetched once from `assets/`, never a `data:` URL; a hard reload paints highlighted fences with no plain-text frame first.
6. `bin/biac preview` with `embed.dataOrigins` listing a host origin → `test/e2e-browser/widget-module.spec.ts` (host page mounts the widget cross-origin) — mounts, because `/assets/` answers the same grant.
7. `ls -l build/assets/index-*.js` — ≤ 350 kB raw, ≤ 120 kB gzip; `gzip -c build/assets/index-*.js | wc -c`.
8. `bin/biac dev` → `/weekly-review` — console clean, fences highlighted, charts draw.

## Who else implements this

Three concerns, each with its own row per repo.

### Concern A — shipping a widget to another origin (module + engine assets)

| Repo      | Has it | Entry points                                                                                         | Approach in one line                                                                                                                                                       |
| --------- | ------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | ABSENT | `research_repos/evidence/core/src/user-components/tags/iframe/schema.ts`                             | Cross-origin output is an `<iframe>` of a page, never a JS module, so there is no module/asset split to decide.                                                            |
| framework | ABSENT | `research_repos/framework/docs/imports.md`, `research_repos/framework/src/npm.ts:92`                 | Its own client resolves `npm:` imports from `https://cdn.jsdelivr.net/npm/<specifier>` at runtime; a library is never bundled into a page, so no export carries an engine. |
| mosaic    | ABSENT | `research_repos/mosaic/packages/core/src/connectors/wasm.ts`                                         | The wasm DuckDB connector runs beside the data, not in a shipped module.                                                                                                   |
| streamlit | ABSENT | `research_repos/streamlit/frontend/lib/src/components/widgets/CustomComponent/ComponentInstance.tsx` | Custom components arrive as a page in an iframe under the component protocol.                                                                                              |

**Count:** 0 of 4 export a JS module with an engine. This is our own capability (ADR-0026, ADR-0028); the decision is ours, and only the byte measurement can settle it.

### Concern B — highlighting a fenced code block

| Repo      | Has it | Entry points                                                                                                | Approach in one line                                                                                                                                                                                    |
| --------- | ------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | FULL   | `research_repos/evidence/core/src/user-components/nodes/fence/Fence.svelte:4`                               | `highlight.js/lib/common` (37 common grammars, one bundle; the file's own comment prices the full set at ~190 grammars / ~1.4 MB) highlighted in the browser on render; unknown language renders plain. |
| framework | FULL   | `research_repos/framework/src/html.ts:3`, `research_repos/framework/src/html.ts:185`                        | Default `highlight.js` import (all grammars) run over `code[class*='language-']` in the browser; `hljs.getLanguage` miss leaves the fence plain.                                                        |
| mosaic    | ABSENT | — (no `shiki`/`prism`/`highlight.js` reference in `research_repos/mosaic` outside `node_modules`)           | No code fences in its docs API; nothing to highlight.                                                                                                                                                   |
| streamlit | FULL   | `research_repos/streamlit/frontend/lib/src/components/elements/CodeBlock/StreamlitSyntaxHighlighter.tsx:22` | `react-syntax-highlighter`'s Prism renderer in the browser.                                                                                                                                             |

**Count:** 3 of 4 highlight, **all three in the browser**, none at build time. Compile-time highlighting is therefore an invention relative to the references; it is justified only by what ours costs at runtime (below), and the PRD records that explicitly.

### Concern C — splitting the client bundle

| Repo      | Has it  | Entry points                                                                             | Approach in one line                                                                                                      |
| --------- | ------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| evidence  | PARTIAL | `research_repos/evidence/cli/vite.config.ts`                                             | SvelteKit's per-route chunks; no `manualChunks` anywhere in the repo.                                                     |
| framework | FULL    | `research_repos/framework/src/build.ts:224`, `research_repos/framework/src/build.ts:292` | Every page is its own `/_import/<hashed>.js`, and every library is a separate CDN request, so nothing is one entry chunk. |
| mosaic    | ABSENT  | —                                                                                        | No single-page app bundle to split.                                                                                       |
| streamlit | ABSENT  | `research_repos/streamlit/frontend/package.json`                                         | One frontend bundle; no chunk-size assertion in the repo.                                                                 |

**Count:** 1 of 4 splits deliberately (framework, by making every page and library a separate request). Our row's vendor groups are the smaller version of that idea.

## Implementation inventory

### framework — per-page chunks and a runtime library resolver

| Concern              | Files                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pipeline / execution | `research_repos/framework/src/build.ts` (page and import chunk naming, hashed `/_import/` paths), `research_repos/framework/src/javascript/files.ts`, `research_repos/framework/src/javascript/transpile.ts` |
| CDN resolution       | `research_repos/framework/src/npm.ts`, `research_repos/framework/src/libraries.ts`                                                                                                                           |
| Highlighting         | `research_repos/framework/src/html.ts` (render-time `highlight.js`, `data-language` on the `pre`)                                                                                                            |
| Edge cases           | unknown language left plain (`hljs.getLanguage` guard); inline expressions inside a fence highlighted text-node by text-node                                                                                 |

### evidence — one common-grammar bundle, client-side

| Concern        | Files                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| UI entry point | `research_repos/evidence/core/src/user-components/nodes/fence/Fence.svelte` (`hljs.highlight`, copy button, theme CSS) |
| Theme          | `research_repos/evidence/core/src/user-components/nodes/fence/hljs-theme.css`                                          |
| Bundle choice  | same file, line 3 comment: common build vs full build (~1.4 MB)                                                        |
| Build config   | `research_repos/evidence/cli/vite.config.ts` (no chunk strategy of its own)                                            |

### streamlit — Prism in the browser

| Concern        | Files                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| UI entry point | `research_repos/streamlit/frontend/lib/src/components/elements/CodeBlock/StreamlitSyntaxHighlighter.tsx` |
| Styling        | `research_repos/streamlit/frontend/lib/src/components/elements/CodeBlock/styled-components.ts`           |
| Edge cases     | `language` optional; missing language skips the highlighter and renders `children`                       |

**The disagreement the slice must settle:** framework and evidence both accept a fixed grammar set shipped once to every visitor (framework: all ~190; evidence: 37 common) and accept unhighlighted fences for everything else. Shiki's `bundledLanguages` model instead reaches every language by fetching a chunk per language on demand — which is why our `build/assets/` has 325 grammar files. Compile-time highlighting is the only option that keeps every language _and_ ships nothing.

## Trade-offs and what we adopt

| Axis                         | Options seen (repo → approach)                                                                                     | Trade-off                                                                                                                                                                                                                                                                         | Our choice, and why                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where a fence is highlighted | evidence/framework/streamlit → browser, on render; none → at build                                                 | Browser: instant for the first grammar already loaded, but a grammar is a runtime fetch and the fence flashes plain (ours flashes on every cold page). Build: nothing to fetch, no flash, cost moves to page compile.                                                             | Build time, in `src/engine/compile-page.ts`. The fence is static content; paying once at compile beats paying per visitor.                                                              |
| Grammar set                  | evidence → 37 common; framework → all 190 in one bundle; ours today → all of `bundledLanguages` as 325 lazy chunks | A fixed set is one request and unhighlighted unknowns; per-language chunks keep every language but the unused ones still land in the output tree.                                                                                                                                 | Keep every language, ship none: the engine loads the grammar at compile time, the browser gets finished markup.                                                                         |
| Exported module shape        | ours today → engine inlined as base64 (ADR-0028); framework → libraries from CDN at runtime; evidence → no module  | Inlining: one import, one CORS grant, 102 MB parsed by the browser. Sibling assets: 3 MB module, host must serve `assets/`, grant widens to `/assets/` (ADR-0028 already names this as "a different decision"). CDN: no bytes of ours, an external origin we refuse to depend on. | Sibling assets under the same `embed.dataOrigins` grant. 102 MB is 98% base64 the browser decodes before the first instruction; the grant is one list either way.                       |
| Entry-chunk strategy         | framework → every page and library its own request; ours → one 1,848 kB chunk                                      | Vendor groups cut the entry while keeping one request graph; lazy per-widget imports cut initial JS but collide with the route-loading work SL-073 owns.                                                                                                                          | `output.advancedChunks` groups (ECharts, DuckDB/Arrow, React vendor) + per-icon `lucide-react` imports. Total initial JS recorded, not claimed as fixed; SL-073 owns the loading order. |

## Gap analysis — what we already have vs the references

| Concern                  | Ours today (file)                                                                                                                                                                                                | Best reference (file)                             | Gap                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Widget module bytes      | `src/cli/commands/build.ts` (`buildWidgetModules`, `assetsInlineLimit` unset), `src/web/src/features/data/bundles.ts` (four `?url` imports)                                                                      | none of the 4 exports a module                    | present and complete in contract, wrong in shape: 101,925,714 B, ~95 MB of it base64 wasm/worker (`build/widgets/revenue-by-region.js`, measured 2026-12-07). |
| Module asset contract    | `test/integration/widget-module.integration.test.ts:58` asserts `data:application/wasm;base64`; `:84` asserts no second copy                                                                                     | —                                                 | the assertion is the old decision; it must invert in this slice.                                                                                              |
| Asset CORS grant         | `src/cli/commands/static-plugins.ts:88` (`previewModuleCors`, `/widgets/` only)                                                                                                                                  | —                                                 | absent for `/assets/`: the cross-origin wasm fetch and worker blob boot (`src/web/src/features/data/duckdb-live.ts` `startWorker`) would be refused.          |
| Highlighting location    | `src/web/src/features/pages/shiki-highlighter.ts` (client `createHighlighter`, `bundledLanguages`, lazy `loadLanguage`), `src/web/src/features/pages/highlighted-pre.tsx` (async effect, plain `pre` until done) | framework `src/html.ts`                           | present but wrong place: the browser pays for the grammar, and the first frame is unhighlighted.                                                              |
| Grammar chunks in output | `build/assets/` — 325 files, most a Shiki grammar (`cpp-*.js`, `emacs-lisp-*.js`, `wolfram-*.js`)                                                                                                                | evidence `Fence.svelte:4` (one 37-grammar bundle) | 324 files no reader asked for.                                                                                                                                |
| Entry chunk              | `build/assets/index-BSGJjeKO.js` — 1,848,562 B                                                                                                                                                                   | framework `src/build.ts:224`                      | one chunk for the whole app: ECharts, DuckDB glue, every widget.                                                                                              |
| Icon imports             | `src/web/src/components/icons.tsx:20`, `src/web/src/components/page-icon-catalog.ts:59` — barrel `lucide-react`                                                                                                  | —                                                 | barrel import: dev cold start pre-bundles 4,644 icon modules.                                                                                                 |
| Bundle budget            | — (no size assertion in `test/integration/static-build.integration.test.ts`)                                                                                                                                     | —                                                 | absent; sizes can regress silently.                                                                                                                           |

## Deviations

- Compile-time highlighting reverses the reference approach (all 3 that highlight do it in the browser). Reason recorded in the trade-off row; the consequence is a page compile that waits on a grammar, measured in T2.
- The widget module stops being a single file. The embed contract becomes "the module plus the `assets/` tree beside it, under one grant" — ADR-0039 replaces ADR-0028's decision, and `docs/pages/ship/embeds.md` says what a host must serve.

## Open decisions

- None: the backlog row fixes the direction, and the three decisions above are settled with the measurements in this PRD.

## Surface

| Layer  | Files                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | `src/engine/data-cors.ts`, `src/engine/compile-page.ts`, `src/engine/highlight-fence.ts` (new)                                                                                                                                                          |
| client | `src/web/src/features/data/bundles.ts`, `src/web/src/features/data/duckdb-live.ts`, `src/web/src/features/pages/highlighted-pre.tsx`, `src/web/src/components/icons.tsx`, `src/web/src/components/page-icon-catalog.ts`, `src/web/vite.config.ts`       |
| cli    | `src/cli/commands/build.ts`, `src/cli/commands/static-plugins.ts`                                                                                                                                                                                       |
| ui     | `docs/pages/ship/embeds.md`, `src/web/src/features/pages/highlighted-pre.stories.tsx`, ADR-0039                                                                                                                                                         |
| tests  | `test/integration/widget-module.integration.test.ts`, `test/integration/static-build.integration.test.ts`, `test/e2e-browser/widget-module.spec.ts`, `src/engine/compile-page.unit.test.ts`, `src/web/src/features/pages/highlighted-pre.unit.test.tsx` |

## Tasks

- [x] T1 — Widget modules reference the SPA's emitted engine assets: `?url&no-inline` on the four imports in `src/web/src/features/data/bundles.ts`, `assetFileNames: "assets/[name]-[hash][extname]"` in `buildWidgetModules`, `/assets/` answered by the same `embed.dataOrigins` grant in `src/cli/commands/static-plugins.ts`, ADR-0039 replacing ADR-0028, `docs/pages/ship/embeds.md` rewritten. Measured: module ≤ 3 MB, one copy of each wasm/worker, build ≤ 3.5 s.
- [ ] T2 — Fences highlighted at compile time: new `src/engine/highlight-fence.ts` (`createCssVariablesTheme` + `codeToHast`, lazy grammars), rehype plugin in `src/engine/compile-page.ts`, `src/web/src/features/pages/shiki-highlighter.ts` deleted, `HighlightedPre` renders finished markup. Measured: no `shiki` in `src/web/src`, no grammar chunks in `build/assets/`, compile time per page.
- [ ] T3 — Lean entry chunk: `output.advancedChunks` groups for ECharts, DuckDB/Arrow and React vendor in `src/web/vite.config.ts`, per-icon `lucide-react/icons/*` imports, budget assertion in `test/integration/static-build.integration.test.ts`. Measured: `index-*.js` ≤ 350 kB raw / ≤ 120 kB gzip, total initial JS recorded.

## Out of scope

- Lazy per-widget imports and route-level preloading — SL-073.
- Dropping `effect` from `src/web/` — SL-073.
- Highlighting the page editor's CodeMirror buffers — it has its own highlighter and never shipped Shiki.
