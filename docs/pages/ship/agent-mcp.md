---
title: Drive biac dev from an agent (MCP)
icon: wrench
sidebar_position: 760
keywords:
  [mcp, agent, dev, tools, streamable-http, inspector, model-context-protocol]
---

# Drive biac dev from an agent (MCP)

`biac dev` serves an MCP endpoint at `http://localhost:<port>/mcp` so a coding agent on the same machine can read a project, query the open page, drive its route, filters, inputs and theme preview, and run statements in the dev-only query console. The port is the one the command prints, `5173` by default.

The endpoint exists only while `biac dev` runs. `biac build`, `biac preview` and `biac serve` have no `/mcp` route and answer `404`.

## Connect a client

The endpoint speaks Streamable HTTP with JSON responses. Add it to Claude Code with the address the dev server prints:

```sh
claude mcp add --transport http biac-dev http://localhost:5173/mcp
```

To browse the tools by hand, start the official MCP Inspector and connect it to the same URL using the Streamable HTTP transport:

```sh
npx @modelcontextprotocol/inspector
```

The endpoint accepts `POST` only; another method answers `405` with an `Allow: POST` header.

## Tools

| Tool                    | Input                                                                                              | Returns                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `list_pages`            | none                                                                                               | JSON array of `{ route, file, title }` for every page                                                     |
| `read_page`             | `{ route }` — a route from `list_pages`, such as `"/weekly-review"`                                | The page's Markdown source as text                                                                        |
| `list_queries`          | none                                                                                               | JSON `{ blocks, files, tables }` of inline SQL blocks, query files and SQL tables                         |
| `read_query`            | `{ name, page? }` — an inline block name or `/queries/<path>`; `page` picks one page               | The query's SQL as text                                                                                   |
| `list_sources`          | none                                                                                               | JSON `{ sources, tables, files }` of declared sources, SQL tables and `data/` files                       |
| `read_source`           | `{ name, kind?, page? }` — `kind` is `"source"`, `"table"` or `"file"`                             | A source or table definition as JSON, or a text `data/` file as UTF-8                                     |
| `list_components`       | none                                                                                               | JSON array of `{ name, file, description?, attributes }` for every component under `components/`          |
| `read_component`        | `{ name }` — a tag name from `list_components`, such as `"KpiCard"`                                | The component's Markdown source, front matter included                                                    |
| `get_errors`            | none                                                                                               | JSON array of `{ file, message, line?, column? }` for every project error; `[]` when the project is clean |
| `run_query`             | `{ sql, limit? }` — one read-only statement and an optional row limit                              | JSON `{ columns, rows, truncated }` from the open page's DuckDB runtime                                   |
| `open_page`             | `{ route }` — a route such as `"/regional-orders"`                                                 | JSON `{ route }` after the open tab navigates to it                                                       |
| `reload_page`           | none                                                                                               | JSON `{ route }` for the current route, then the tab reloads                                              |
| `list_filters`          | none                                                                                               | JSON `{ route, filters }` where each filter is `{ id, serializedValue?, applied }`                        |
| `set_filter`            | `{ id, value }` — a filter id from `list_filters` and its URL-param value                          | JSON `{ route, filters }` after the filter applies to tables, charts and the URL                          |
| `clear_filter`          | `{ id }` — a filter id from `list_filters`                                                         | JSON `{ route, filters }` after that filter clears                                                        |
| `reset_filters`         | none                                                                                               | JSON `{ route, filters }` after every filter, input and chart selection clears                            |
| `set_console_sql`       | `{ sql }` — the whole statement the console's editor should hold                                   | JSON `{ sql, tables, status }` after the editor holds it; it does not run                                 |
| `run_console_query`     | none                                                                                               | JSON `{ sql, tables, status, columns?, rows?, truncated?, error? }` after the console's Run settles       |
| `read_console`          | none                                                                                               | JSON `{ sql, tables, status, columns?, rows?, truncated?, error? }` for the console as it stands          |
| `get_theme`             | none                                                                                               | JSON `{ configMode, resolvedMode, configBrand, effectiveBrand, previewActive, tokens }` for the open page |
| `set_theme`             | `{ mode?, brand? }` — `"light"` or `"dark"`, and a partial `brand` merged over the current preview | The same JSON shape as `get_theme` after the validated preview applies to the open page                   |
| `write_theme_to_config` | `{ mode?, brand? }` — a non-empty patch; `brand` merges over the disk config                       | JSON `{ configMode, configBrand, reloaded: true }` after the atomic write, and open pages reload          |

Tool failures come back as a tool error (`isError: true`) whose text names the offending value. An unknown page route, query, source, component or filter id names what was asked for; an ambiguous name names the candidates, and `page`, `kind` or `name` selects one. An unknown filter id lists the ids `list_filters` currently reports, and an unknown component tag suggests the closest one `list_components` holds.

The catalog tools describe the project as the dev server sees it. `list_queries` returns blocks as `{ name, page, file }`, query files as `{ name, file }` with names under `/queries/`, and tables as `{ name, source, scope }` with `page` added when `scope` is `"page"`. `list_sources` adds `{ name, url }` for each declared source and `"data/…"` paths for data files. `list_components` returns each component as `{ name, file, description, attributes }` — the tag a page writes, its project-relative file, the front-matter `description` when it has one, and every declared attribute with its `type`, `required` and, where declared, `default`, `description` and `options`. A project with no `components/` directory lists `[]`; a component file that breaks a rule of its own returns an error naming that file, the same fault `get_errors` reports for every page that calls it.

## Run queries

`run_query` runs against the DuckDB runtime of the browser page open on the dev server, so it sees exactly the data and sessions that page loaded. The page-control tools also act on that open page, through the same filter collection and URL the page's own inputs use. A page must be open: with no connected page any of these tools returns an error naming the dev URL to open and asking you to retry:

```text
No open biac page is connected; open http://localhost:5173/ in a browser and retry
```

`set_filter` takes a value in its URL-param string form — the same form that appears in the page's query string — and applies it with the filter's serialize/deserialize codec, so setting `region` to `West` narrows the page exactly as picking `West` in the input does. Filters with `column: false` (the `{{params.*}}` inputs) are included in `list_filters` and re-run queries that read them. `clear_filter` removes one URL param and `reset_filters` clears every filter, input and chart selection.

`sql` must be one read-only `SELECT` or `WITH` statement. Anything else — a writing statement, a `WITH` body that writes, or two statements separated by a semicolon — is refused before DuckDB runs it.

`limit` is an integer from `1` to `1000`; omit it for `100`. The tool fetches one row more than the limit and sets `truncated` to `true` when the result had more rows, so a full page of rows with `truncated: true` means the real result is longer.

The console's three run against `/__biac/console/`, the dev-only query surface: `set_console_sql` writes the console's editor without running, `run_console_query` runs what that editor holds, and `read_console` reports the statement, the tables on offer and one result with `status` of `"empty"`, `"running"`, `"rows"` or `"error"`. They drive the same screen a person sees, so an agent and a reader never disagree about the last run. With no console open on the tab they return an error naming the route:

```text
No query console is mounted; open /__biac/console/ under biac dev and retry
```

## Preview a theme

`set_theme` previews a runtime mode and/or a partial `brand` patch on the open page without touching `biac.config.ts` or the reader's stored theme preference. The server merges the patch over the current preview brand, validates it with the same rules as `biac.config.ts` and computes the CSS before sending it to the tab. Objects merge recursively while arrays and scalars replace; a colour still needs both `light` and `dark` once merged. An invalid colour returns the config error naming the key path, colour, token, ratio and floor, and leaves the page unchanged.

The preview is transient: reload restores the disk config, `get_theme` reports the resolved mode and computed token values as the page currently renders them, and page-level brand overrides still win over the project preview.

`write_theme_to_config` persists a non-empty `{ mode?, brand? }` patch to `biac.config.ts` without needing an open page. The server merges `brand` over the disk config, validates the result with the same rules as `biac.config.ts`, rewrites only the `theme` and `brand` initializer spans (inserting a missing property) and leaves every other byte — comments, unrelated keys, trailing commas — untouched. The edited text is validated before an atomic temp-file rename; the existing config watcher then reloads open pages. A missing file, or a default export that is not an object literal, is refused with an error naming the property to edit rather than rewriting the file.

## Safety

- **Loopback only.** The socket's remote address and the `Host` hostname must both be loopback (`localhost`, `127.0.0.0/8` or `::1`). Binding the dev server beyond loopback never exposes the endpoint, because requests from other interfaces are refused with `403`.
- **No browser callers.** Any request carrying an `Origin` header is refused with `403`, even the dev server's own origin. MCP clients are not browsers, so the header only signals an unwanted browser caller.
- **Source URLs are redacted.** `list_sources` and `read_source` drop credentials and replace a source URL's query string with `?<redacted>`, so a signed URL's secret never appears in a tool result. Project-relative paths such as `data/warehouse.duckdb` are unchanged.
- **Project access is read-only except `write_theme_to_config`.** That tool rewrites only the `theme` and `brand` initializer spans in `biac.config.ts` after validation and leaves every other byte untouched; no tool writes a page, component or data file. `run_query` refuses anything except a single read-only statement, the page-control tools change only the open tab's route, reload or filters, the console's three change only its editor and its last run, and `set_theme` changes only a transient in-memory preview cleared on reload.
