# SL-103 — operate a biac page through in-browser WebMCP tools

Milestone: Phase 20 — Agent control · State: in-progress · Depends on SL-102b | — · Closes: —

## Outcome

An in-browser agent discovers and calls one tool per interactive page control, and every call changes the page, its URL and its data exactly as the visible control does.

## Demo

1. Cold start: `bin/biac build && bin/biac preview`, open `http://localhost:<port>/weekly-review` with WebMCP enabled (or with the official `@w3c/webmcp-polyfill` injected for the check).
2. Call `list_filters`, then call `set_filter` with `{ "id": "region", "value": "West" }`.
3. See the Region control select West, `?region=West` in the URL, and the table and charts narrow exactly as choosing West by hand does.
4. Open a browser without WebMCP: the page renders and its console stays clean — no error and no WebMCP log.
5. Reload: the URL-restored filter state and the registered tools match the page.

## Who else implements this

| Repo      | Has it | Entry points | Approach in one line                                                                                                                           |
| --------- | ------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | ABSENT | —            | No WebMCP, `document.modelContext`, `window.toolManager` or tool registration exists; its MCP docs cover backend Studio/Docs MCP servers only. |
| framework | ABSENT | —            | No WebMCP or browser tool registration exists.                                                                                                 |
| mosaic    | ABSENT | —            | No WebMCP or browser tool registration exists; its MCP-adjacent code is server-side data querying.                                             |
| streamlit | ABSENT | —            | No WebMCP or browser tool registration exists.                                                                                                 |

**Count:** 0 of 4 implement this. The capability is an invention relative to the four product references, justified by the W3C WebMCP draft and official polyfill (`@w3c/webmcp-polyfill` 0.2.2) and by the product need to let an in-browser agent operate the same UI state a person does. This is the browser counterpart to the dev-server MCP tools shipped in SL-102a/b/c.

## Implementation inventory

None of the four feature references implements WebMCP, so no product inventory applies. The normative references read for this PRD are:

| Concern                      | Files                                                                                                                                                                                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standard / API               | `research_repos/webmcp/index.bs`, `research_repos/webmcp/README.md`, `research_repos/webmcp/implementation-status.md`                                                                                                                                                                                           |
| Runtime ship surface         | `src/contract/page-controls.ts`, `src/contract/agent.ts`, `src/web/src/features/agent/page-control-handlers.ts`, `src/web/src/features/agent/page-controls.tsx`                                                                                                                                                 |
| Shared state a click mutates | `src/web/src/features/filters/filters.ts`, `src/web/src/features/filters/filter.ts`, `src/web/src/features/filters/page-filters-context.tsx`, `src/web/src/features/widgets/inputs/filter-select.tsx`, `src/web/src/features/widgets/inputs/dropdown.tsx`, `src/web/src/features/widgets/inputs/filter-bar.tsx` |
| Mount and teardown           | `src/web/src/features/pages/markdown-page.tsx`, `src/web/src/features/pages/page-router.tsx`, `src/web/src/router.tsx`                                                                                                                                                                                          |
| Table controls               | `src/web/src/features/widgets/table/data-table.tsx`, `src/web/src/features/widgets/table/table.tsx`, `src/web/src/features/widgets/table/sort-rows.ts`, `src/web/src/features/widgets/table/table-filter-model.ts`                                                                                              |
| Theme and language           | `src/web/src/features/chrome/theme-toggle.tsx`, `src/web/src/features/chrome/theme-mode.tsx`, `src/web/src/features/chrome/use-theme.ts`, `src/web/src/features/chrome/language-menu.tsx`, `src/web/src/features/chrome/use-language.ts`                                                                        |
| Navigation                   | `src/web/src/features/chrome/sidebar-nav.tsx`, `src/web/src/features/chrome/nav-toc.tsx`, `src/web/src/features/pages/page-router.tsx`                                                                                                                                                                          |
| Search                       | `src/web/src/features/search/site-search.tsx`, `src/web/src/features/search/use-search-shortcut.ts`, `src/web/src/features/widgets/inputs/search.tsx`                                                                                                                                                           |
| Official polyfill            | `@w3c/webmcp-polyfill` 0.2.2 (`dist/polyfill.js`, `dist/auto.js`), type source `webmcp-types`                                                                                                                                                                                                                   |

The current polyfill exposes `document.modelContext.registerTool(tool, { signal })`, `getTools()` and `executeTool(tool, input)`. A tool has `name`, `description`, `inputSchema`, `execute` and optional output metadata; disposal aborts the registration's `AbortSignal`. The older `window.toolManager` text in `research_repos/webmcp/index.bs` is not what the polyfill implements, so the runtime boundary follows `document.modelContext` and feature-detects that exact object.

## Trade-offs and what we adopt

| Axis                | Options seen (repo → approach)                                                                                                        | Trade-off                                                                                                                      | Our choice, and why                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime API         | WebMCP polyfill → `document.modelContext.registerTool` with abort signal; older spec text → `window.toolManager.registerTool`         | The standard is still moving; supporting two parallel registries adds code for no current consumer.                            | Feature-detect and use `document.modelContext`; treat absence as "do nothing". One adapter isolates the draft API so later spec shifts stay there.                                                               |
| Polyfill in product | Polyfill → conditional auto import; our preview requirement → browser with native WebMCP or official polyfill in tests                | Bundling the polyfill downloads code native browsers do not need and can mask native API differences.                          | Never ship the polyfill in the app; inject it in browser tests and manual checks. The app only uses a native or test-installed `document.modelContext`.                                                          |
| Source of actions   | Dev MCP → bridge handlers over HMR; click → `Filters`/router/component state                                                          | Reimplementing actions for WebMCP drifts from the UI; calling dev bridge from preview would couple production to dev-only HMR. | WebMCP tools call the same page models and mutation methods clicks call, through shared tool definitions and filter operations; it does not depend on the dev bridge.                                            |
| Tool lifetime       | Polyfill → abort signal removes a tool; page UI → route and component remounts                                                        | Registering once at startup leaves stale tools after navigation; never disposing duplicates names on remount.                  | Each mounted page registers its tools and aborts them on cleanup; the router or a page provider re-registers on the next mount.                                                                                  |
| Schema sharing      | Existing dev controls → string-only input schemas in `src/contract/page-controls.ts`; later controls need booleans, enums and numbers | Reusing string-only schemas for sort/pagination/theme forces awkward encoding; broadening now changes dev MCP too.             | Reuse the filter tool definitions and parser unchanged for this slice's first piece. Broaden shared schema types only in the task that introduces the first non-string control, keeping one definition per tool. |

## Gap analysis — what we already have vs the references

| Concern                                                              | Ours today (file)                                                                                                                                                                                                   | Best reference (file)                                                                                     | Gap                                                                                                                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser WebMCP tools                                                 | Absent; no `document.modelContext` usage in `src/`                                                                                                                                                                  | `@w3c/webmcp-polyfill` README and `dist/polyfill.js`; `research_repos/webmcp/README.md`                   | Absent. Nothing registers a tool in a production/preview page.                                                                                              |
| Filter tool definitions                                              | Complete for dev MCP in `src/contract/page-controls.ts` (`SET_FILTER_TOOL`, `CLEAR_FILTER_TOOL`, `LIST_FILTERS_TOOL`, `RESET_FILTERS_TOOL`, `parsePageControlParams`)                                               | No product reference implements tools; W3C examples show imperative registration with typed input schemas | Present but reachable only from the dev MCP bridge. Reuse the definitions; they are build-time data in the SPA.                                             |
| Filter actions                                                       | Complete in `src/web/src/features/agent/page-control-handlers.ts` over `Filters`; UI inputs use the same `Filters` methods via `src/web/src/features/filters/page-filters-context.tsx`                              | `src/web/src/features/filters/filters.ts`, `filter.ts`                                                    | Present for dev MCP and clicks, not registered as browser tools in preview. Shared action extraction needed so both tool surfaces and clicks stay one path. |
| Page tool lifetime                                                   | Partial: dev registry `src/web/src/features/agent/page-controls.tsx` registers router and filters only when `import.meta.hot` is set in `src/web/src/features/pages/markdown-page.tsx` and `src/web/src/router.tsx` | Polyfill `registerTool` with `AbortSignal`; page lifecycle in `markdown-page.tsx`                         | Absent for production; WebMCP registration must live outside the dev-only gate and dispose on unmount.                                                      |
| Feature detection / absence                                          | Absent                                                                                                                                                                                                              | Polyfill conditional-import guidance and draft secure-context requirement                                 | Absent: no guard exists, so adding direct `document.modelContext` access would throw or log where the API is missing.                                       |
| Other controls (sort/pagination, theme/language, navigation, search) | Present as UI interactions (`data-table.tsx`, `theme-toggle.tsx`, `language-menu.tsx`, `sidebar-nav.tsx`, `site-search.tsx`), with local or URL state                                                               | No product reference has a WebMCP mapping                                                                 | Absent as tools. Each needs its own registration from the mounted control state (follow-up tasks).                                                          |

The `SL-102a/b/c` ledger claims survive: dev-server MCP tools remain dev-only and unchanged in behavior. This slice adds the in-browser WebMCP surface rather than replacing the dev server.

## Deviations

- The polyfill is a test and manual-check dependency, not part of the shipped SPA. Native or injected `document.modelContext` is the only runtime input.
- WebMCP tools are registered in production/preview pages as well as dev, unlike the dev MCP bridge which is intentionally `import.meta.hot`-gated.

## Open decisions

- Remaining controls' exact tool names and input schemas (sort, pagination, theme, language, navigation, search) are decided in the task that adds each control, after listing the control's actual state and click handler. The shared filter definitions are settled now.
- Whether the hostname probe for `biac preview` needs any polyfill injection in the manual check is operational only; official test coverage injects the polyfill before the app loads.

## Surface

| Layer  | Files                                                                                                                                                                   |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | None. WebMCP is a browser-page capability; the dev MCP engine server stays unchanged.                                                                                   |
| client | New `src/web/src/features/webmcp/` adapter and filter tool registration; shared filter operations extracted from `src/web/src/features/agent/page-control-handlers.ts`. |
| ui     | Mount the non-visual registration inside the page filter tree in `src/web/src/features/pages/markdown-page.tsx`; no visual change.                                      |
| tests  | Web unit tests with `FakeWebMcpContext`, property tests over filter operations, browser e2e in `test/e2e-browser/` through the official polyfill against preview.       |

## Tasks

- [x] T1 — WebMCP filter tools: feature-detect `document.modelContext`, register `list_filters`, `set_filter`, `clear_filter` and `reset_filters` from the mounted `Filters` collection, abort on unmount, and prove the tool effect equals a click; tests, e2e preview, manual demo.
- [x] T2 — WebMCP navigation tools: expose the mounted router's page list and `open_page`/reload so an agent can navigate as the sidebar links do.
- [ ] T3 — WebMCP table tools: expose sort and pagination for the mounted table widget from its local state, scoped to the active table.
- [ ] T4 — WebMCP chrome tools: expose theme mode and page language through the same state hooks the toggles use.
- [ ] T5 — WebMCP search tools: expose site search, sidebar search and filter-backed search inputs through the same query/model state a person edits.
- [ ] T6 — Docs: document the browser-side WebMCP tool catalog and feature-detection behavior beside `docs/pages/ship/agent-mcp.md`.

## Out of scope

- Replacing or changing the dev-server MCP endpoint and its loopback transport (SL-102a/b/c remain as shipped).
- Shipping a polyfill or changing browser support; browsers without native WebMCP simply have no tools.
- Declarative HTML form tools, cross-origin iframe tool exposure, and model-invoked natural-language workflows beyond the imperative tool registration.
- New visual controls or redesigns of existing controls.
