# SL-102b — MCP tools drive the open biac page: open, reload, filters and inputs

Milestone: Phase 20 — Agent control · State: open · Depends on: SL-102a · Closes: —

## Outcome

From an MCP client connected to `bin/biac dev`, a coding agent can navigate or reload the open page and read or set the page's filters and inputs, with the same live effect on tables, charts and the URL as using the controls — without editing page source or URL by hand.

## Demo

1. `bin/biac dev --port 5175`, open `http://localhost:5175/weekly-review`, connect an MCP client to `http://localhost:5175/mcp`.
2. `open_page` with `{ "route": "/regional-orders" }` navigates the open tab to that route.
3. `list_filters` names the page's filters and inputs with `id`, serialized value and `applied`; `set_filter` sets one filter as a URL-param string and the table and charts narrow exactly as an input click would; the URL query param changes; `clear_filter` removes one and `reset_filters` clears all.
4. Set a `{{params.*}}` input (a filter with `column: false`), and its query re-runs.
5. `reload_page` reloads the open tab and the page returns at the same route with the same query state.
6. With no tab open, a tool returns a structured error naming the dev URL to open; an unknown filter id names the available ids.

## Who else implements this

| Repo        | Has it                     | Entry points                                                                                   | Approach in one line                                                                                                                                                                                             |
| ----------- | -------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `evidence`  | ABSENT for this capability | `research_repos/evidence/docs/mcp/studio.mdx`, `research_repos/evidence/docs/mcp/overview.mdx` | Documents an MCP server with read/query tools (`list_project_pages`, `get_page_content`, `run_query`) but no tool opens a page, reloads it, or reads/sets filters or inputs; server source is not in this clone. |
| `framework` | ABSENT                     | —                                                                                              | No MCP server or agent-control endpoint (search over `research_repos/framework` for `modelcontextprotocol`, `mcp server`, `mcp-server`, `webmcp` matched no file).                                               |
| `mosaic`    | ABSENT                     | —                                                                                              | Same search over `research_repos/mosaic` matched no file.                                                                                                                                                        |
| `streamlit` | ABSENT                     | `research_repos/streamlit/specs/2025-12-23-st-app/product-spec.md`                             | Only a roadmap issue link (#11333) in the product spec; no implementation in the clone.                                                                                                                          |

**Count:** 0 of 4 implement live page control through an agent protocol. The chat-driven UI references are component-level; this sub-slice adds the server↔browser command channel our dev stack owns.

## Implementation inventory

### evidence

| Concern                         | Files                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Existing MCP contract to extend | `research_repos/evidence/docs/mcp/studio.mdx` (tool catalogue, Streamable HTTP, auth per request; no live-control tools) |
| Live page control tools         | absent                                                                                                                   |
| Browser channel                 | absent from the documented surface                                                                                       |

No implementation files exist to port; the local filter and theme models below are the source of truth.

## Trade-offs and what we adopt

| Axis                       | Options seen                                                                                                                                                                                                                                                                               | Trade-off                                                                                                        | Our choice, and why                                                                                                                                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live browser channel       | SL-102a established Vite HMR custom events (`src/engine/agent-bridge.ts`, `src/web/src/features/agent/agent-bridge.ts`) over `server.environments.client.hot.on` / `import.meta.hot.send`                                                                                                  | Broadcast reaches every tab; first reply settles the call                                                        | Reuse the SL-102a bridge with a per-call id; commands are idempotent, every open tab applies them and the first reply resolves the MCP call; 2 s timeout returns a structured error. No second socket or port.                                                                                        |
| Navigating and reloading   | no reference; TanStack router in `src/web/src/features/pages/page-router.tsx`; reload fallback `window.location.reload` at line ~178                                                                                                                                                       | Direct `window.location` navigation reloads the SPA and loses in-memory state; router navigation keeps the shell | `open_page` calls the app router's `navigate({ to: route })` (leading slash, unknown route answered by the not-found page as a typed URL would); `reload_page` calls `window.location.reload()`.                                                                                                      |
| Reading filters and inputs | our inputs all bind to the page's `Filters` collection via `usePageFilter` (`src/web/src/features/filters/use-page-filter.ts`), including `{{params.*}}` inputs with `column: false`; `Filters` exposes `get`, `heldParams`, `chartSelections` (`src/web/src/features/filters/filters.ts`) | A separate input registry would duplicate the filter model and drift                                             | `list_filters` reads the mounted `Filters` collection registered by `FiltersProvider` (`src/web/src/features/filters/page-filters-context.tsx`): ids, `serializedValue`, `isApplied`, plus the current route. One family covers filters and inputs.                                                   |
| Setting filters            | `Filter.value` setter writes the URL via `FilterUrlPort` (`filter-url-port.ts`) and publishes clauses; `applySerialized(raw)` is the URL-param codec (`src/web/src/features/filters/filter.ts`)                                                                                            | Accepting typed JSON would need per-input codecs outside the model                                               | `set_filter` takes `{ id, value: string }` in the same serialized form a URL param uses and calls `filter.applySerialized(value)`; `clear_filter` calls `applySerialized(undefined)`; `reset_filters` calls `filters.resetAll()`. The call, an input click and a URL edit converge on the same state. |
| Unknown ids and no page    | no reference                                                                                                                                                                                                                                                                               | Silent no-op leaves the agent guessing                                                                           | Unknown filter id returns `isError: true` naming the id and the known ids from `list_filters`; no connected page names the dev URL and that a page must be open.                                                                                                                                      |

## Gap analysis — what we already have vs the references

| Concern                  | Ours today (file)                                                                                                                                                                                                                                                                                                | Best reference (file)               | Gap                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------- |
| Page navigation          | complete in browser — `buildPageRouter` and route components (`src/web/src/features/pages/page-router.tsx`); `open_page` has no external trigger                                                                                                                                                                 | none (evidence has no live control) | present but unreachable                               |
| Page reload              | complete — reload on route chunk recovery (`page-router.tsx`), manual reload; no external trigger                                                                                                                                                                                                                | none                                | present but unreachable                               |
| Filters and inputs model | complete — `Filters` (`src/web/src/features/filters/filters.ts`), `Filter` (`filter.ts`), `PageFiltersContext`/`FiltersProvider` (`page-filters-context.tsx`), `usePageFilter` (`use-page-filter.ts`), `browserFilterUrlPort` (`filter-url-port.ts`), input widgets under `src/web/src/features/widgets/inputs/` | none                                | present but unreachable; needs registration and tools |
| Page control registry    | absent — `Filters` instance is local React state in `MarkdownPage` (`src/web/src/features/pages/markdown-page.tsx`), router in `src/web/src/router.tsx`                                                                                                                                                          | —                                   | absent                                                |
| Bridge transport         | provided by SL-102a (`src/contract/agent.ts`, `src/engine/agent-bridge.ts`, `src/web/src/features/agent/agent-bridge.ts`)                                                                                                                                                                                        | —                                   | depends on SL-102a shipping                           |

## Deviations

- Only the single open page instance per tab is controllable; multiple tabs all apply idempotent commands and the first answer settles the call. No tab targeting by client id.
- Page source editing stays with the editor (`src/engine/page-source-endpoint.ts`, `src/web/src/features/editor/page-source-client.ts`); MCP does not write pages.

## Open decisions

- None beyond SL-102a's bridge contract; the tool names and semantics above are settled.

## Surface

| Layer    | Files                                                                                                                                                                                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine   | `src/engine/mcp-dev-server.ts` (register control tools), `src/engine/agent-bridge.ts` (reuse)                                                                                                                                                                        |
| contract | `src/contract/agent.ts` (control payloads)                                                                                                                                                                                                                           |
| client   | new `src/web/src/features/agent/page-controls.tsx`; `src/web/src/router.tsx` (register router navigate/reload); `src/web/src/features/pages/markdown-page.tsx` (register mounted `Filters`); `src/web/src/features/agent/agent-bridge.ts` (dispatch control methods) |
| ui       | no new screen; the open page updates in place; `playwright-cli` verifies table, charts and URL                                                                                                                                                                       |
| tests    | unit tests with fake router/filters; server integration tests for unknown id/no page; `test/e2e-browser/mcp-page-control.spec.ts` on `bin/biac dev` with real MCP client and browser page; `playwright-cli` pass                                                     |

## Tasks

- [ ] T1 — Add the dev-only page control registry: `src/web/src/features/agent/page-controls.tsx` plus registration from `src/web/src/router.tsx` (navigate + reload) and `src/web/src/features/pages/markdown-page.tsx` (mounted `Filters`); unit tests with fake router/filters; confirm nothing mounts in production builds.
- [ ] T2 — Implement bridge handlers and MCP tools for `open_page`, `reload_page`, `list_filters`, `set_filter`, `clear_filter`, `reset_filters` over `applySerialized`/`resetAll`; errors name unknown id and available ids; unit and server integration tests.
- [ ] T3 — e2e-browser test on `bin/biac dev` + real MCP client + real page: `open_page` changes route, `set_filter` narrows table/chart rows and writes the URL, `clear_filter`/`reset_filters` restore them, a `{{params.*}}` input re-queries; close with a `playwright-cli` pass and the demo above.

## Out of scope

- Runtime theme tools: SL-102c.
- In-browser WebMCP tool registration for UI controls: SL-103.
- Writing page source or config files; non-dev builds.
