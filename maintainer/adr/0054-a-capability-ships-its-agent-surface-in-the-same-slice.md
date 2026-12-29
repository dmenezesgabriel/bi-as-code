# ADR-0054 — A capability ships its agent surface in the same slice

Status: accepted
Date: 2026-12-21
Relates to: [ADR-0066](0066-a-stride-threat-model-covers-the-dev-surfaces.md)

## Context

biac gives an agent two ways to act on a project. `biac dev` serves an MCP endpoint at `/mcp` (`src/engine/mcp-dev-server.ts`), whose tools reach the open tab over the HMR bridge. A rendered page registers WebMCP tools (`src/web/src/features/webmcp/register-webmcp-tools.ts`) through `document.modelContext`, so an agent running in the reader's own browser operates the controls the page shows.

Where the two surfaces overlap they already read one definition set: `src/contract/page-controls.ts` declares the name, description and input schema of `open_page`, `reload_page`, `list_filters`, `set_filter`, `clear_filter`, `reset_filters`, `list_tables`, `sort_table`, `paginate_table`, `read_chrome`, `set_theme`, `set_language` and `search_pages`, and each registration takes the subset its surface can serve.

The subsets have drifted, and nothing records which omissions are decisions. The dev MCP registers no table tool, so a table can be sorted from a browser agent and not from a server-side one. WebMCP registers no project read and no config write, which a page cannot do but which no document says. A capability can also exist for one audience alone: `run_query` reaches the engine from an agent and from no person, while a query console would give a person ad-hoc SQL and no tool of its own.

The cost is not only a missing tool. Two registrations that grow independently let a tool call and a click diverge, and leave a person and an agent looking at the same screen seeing different things while both are told they are looking at the page.

## Decision drivers

- A tool call and the visible control share one code path, so they cannot mean different things.
- One place declares a tool's name, description and schema; two registrations read it.
- A capability is not shipped twice, once per audience.
- A surface that cannot reach an action says so, rather than growing a tool that cannot work.

## Options considered

| Option                                            | Pro                                                              | Con                                                                                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Each surface grows on its own                     | No rule to apply and no template change                          | The drift that already exists: table tools on one surface, catalog reads on the other, and no record of why either is missing |
| Keep WebMCP only and retire the dev MCP           | One registration, one definition set                             | A server-side agent would need a browser context, and the project catalog reads, which live on the node side, would be lost   |
| One rule, one shared definition set, one function | A tool and its control cannot diverge; a PRD carries the surface | Every capability pays for both tools in the slice that builds it                                                              |

## Decision

Every user-facing capability ships its agent surface in the slice that builds it: for each action and each readable state the capability has, a tool on every surface that can reach it.

- The dev MCP server registers the tool; the WebMCP surface registers it on the page that owns the state.
- An existing tool that already reaches the action is the tool. A PRD names, per action, either the existing tool or the gap no tool reaches, and a tool that only duplicates an existing one is dropped.
- A tool's definition lives in `src/contract/` beside the others, so both registrations read one declaration and neither can drift in wording or in shape.
- The tool calls the same function the visible control calls. A second execution path behind a tool is the defect this decision exists to prevent.
- A capability that a surface cannot reach omits that surface's tool and states why.

### Where a surface cannot reach the action

- **Node-side project access.** Reading a page's markdown, a query's SQL, a source definition, a data file or a compile error, and writing `biac.config.ts`, happen against the dev server's filesystem (`ProjectCatalog` and the theme tools under `src/engine/`). A page has no filesystem, so these have no WebMCP twin. `list_pages` is the exception that proves the rule: it has a twin because the page already holds the nav tree.
- **Redacted reads.** A tool result carries a source URL only in the form `redactedUrl` produces — user info dropped, query string replaced (`src/contract/redacted-url.ts`). A read whose faithful form is a credential-bearing URL is not exposed beyond that form.
- **Build- and command-time behaviour.** `biac build`, `biac preview` and `biac serve` have no page state to drive and no tool.
- **Dev-only surfaces.** A surface that exists only under `biac dev` exposes its tools only there. The query console's route is dev-only, so its tools exist only while that route is open.

### State at acceptance

- The dev MCP registers no `list_tables`, `sort_table` or `paginate_table`; WebMCP registers all three. A table is operable by a browser agent and readable only by a server-side one.
- WebMCP registers no catalog read and no `write_theme_to_config`; both are node-side and excluded above.

The first is a deviation under this decision, not an exception to it, and is tracked in the backlog. The second is the exclusion in practice.

## Consequences

- A PRD carries an "Agent surface" section: one row per action and readable state, naming the existing tool reused or the new tool, per surface. A capability whose surface does not apply says so and why.
- Adding a tool is one edit in `src/contract/` plus one registration per surface; a surface that omits it states the reason.
- Every new tool enlarges the surface a threat model must cover: a tool that reads or writes project state gets a threat row and the test that covers it, in the slice that adds it ([ADR-0066](0066-a-stride-threat-model-covers-the-dev-surfaces.md)).
- A capability reachable only by agents is now a design smell. `run_query`'s capability is exposed to people through the same function, or it is a capability only agents have.
