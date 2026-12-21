---
title: Operate a page from an in-browser agent (WebMCP)
icon: list-checks
sidebar_position: 765
keywords:
  [
    webmcp,
    model-context,
    agent,
    browser,
    tools,
    filters,
    table,
    sort,
    pagination,
    theme,
    language,
    search,
    navigation,
    console,
    sql,
    accessibility,
  ]
---

# Operate a page from an in-browser agent (WebMCP)

A biac page registers one tool per interactive control through the browser's WebMCP API, so an agent running in the page's own browser can list the filters, set one, sort a table, switch the theme or language, search the site and navigate. Each call changes the page exactly as the visible control does. The tools belong to the page, not to a server: they work under `biac dev`, `biac preview`, `biac serve` and a static `build/` alike. The query console's three are the exception — they exist only under `biac dev`, because the console does.

The dev server's own tools are a different surface, for an agent on the same machine: see [Drive biac dev from an agent (MCP)](/ship/agent-mcp).

## Where the tools come from

The page looks for `document.modelContext` once it mounts. When the browser exposes WebMCP, the context registers the page's tools; when it does not, nothing registers — the page renders and behaves as usual, no error is thrown and nothing is logged.

A browser without WebMCP can borrow one with the official polyfill (`@w3c/webmcp-polyfill`); the project does not ship it, because a reader who does not run an agent has no use for it.

Tools are built from the state the visible controls already use: the filter collection and URL the inputs mutate, the table's local sort and pager state, the theme and language hooks the header toggles call, and the search model the sidebar box edits. A tool call and a click therefore share one code path rather than two.

## Tools

| Tool                | Input                                                                         | Returns                                                                                             |
| ------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `list_pages`        | none                                                                          | JSON `{ pages: [{ route, title }] }` for the pages the sidebar links                                |
| `open_page`         | `{ route }` — a route such as `"/weekly-review"`                              | JSON `{ route }` after the tab navigates                                                            |
| `reload_page`       | none                                                                          | JSON `{ route }` for the current route, then the tab reloads                                        |
| `list_filters`      | none                                                                          | JSON `{ filters: [{ id, serializedValue?, applied }] }`                                             |
| `set_filter`        | `{ id, value }` — a filter id and its URL-param value                         | JSON `{ filters }` after the page, charts and URL update                                            |
| `clear_filter`      | `{ id }` — a filter id from `list_filters`                                    | JSON `{ filters }` after that filter clears and its URL param goes                                  |
| `reset_filters`     | none                                                                          | JSON `{ filters }` after every filter, input and chart selection clears                             |
| `list_tables`       | none                                                                          | JSON `{ tables: [{ id, name, columns, sort, page, pageCount, rowCount }] }` for every mounted table |
| `sort_table`        | `{ table, column, direction }` — `direction` is `"asc"`, `"desc"` or `"none"` | JSON `{ table }` after the sort; any sort returns to page 1                                         |
| `paginate_table`    | `{ table, page }` — a 1-based page from `list_tables`                         | JSON `{ table }` after the pager moves                                                              |
| `read_chrome`       | none                                                                          | JSON `{ theme, language?, languages }` for the page's reader-facing settings                        |
| `set_theme`         | `{ mode }` — `"light"` or `"dark"`                                            | JSON `{ theme, language?, languages }` after the mode applies and persists for this reader          |
| `set_language`      | `{ language }` — a code from `read_chrome`'s `languages`                      | JSON `{ theme, language?, languages }` after the page renders in it and writes the URL              |
| `search_pages`      | `{ query }` — text; `""` clears the box                                       | JSON `{ query, results: [{ route, title }] }` ranked; open one with `open_page`                     |
| `set_console_sql`   | `{ sql }` — the whole statement the console's editor should hold              | JSON `{ sql, tables, status }` after the editor holds it; it does not run                           |
| `run_console_query` | none                                                                          | JSON `{ sql, tables, status, columns?, rows?, truncated?, error? }` after the console's Run settles |
| `read_console`      | none                                                                          | JSON `{ sql, tables, status, columns?, rows?, truncated?, error? }` for the console as it stands    |

Each table's `columns` are `{ id, title }` in header order, and only those columns can be sorted by. `set_language` registers only when the project declares two or more languages.

## Scope and lifecycle

The mounted page owns its tools. Navigating unregisters the tools of the page being left and registers the tools of the page being entered, so `list_filters` after `open_page` reports the new page's filters rather than the old ones.

Filters are written to the URL in the same URL-param form `set_filter` takes, so a call survives a reload and can be shared as a link. A sort and a page are local to the open table and reset when the page reloads. The theme choice persists for this reader; the language choice is written to the page URL.

## The query console

The console at `/__biac/console/` registers `set_console_sql`, `run_console_query` and `read_console` beside the tools the result grid registers as a table. They exist only under `biac dev`: `biac build`, `biac preview` and `biac serve` have no console route, so a built report lights up none of them.

`status` is `"empty"` before a statement runs, `"running"` while one is in flight, `"rows"` with `columns`, `rows` and `truncated`, or `"error"` with the engine's message or the refusal that named the statement. Rows and an error never arrive together. A statement that writes is refused before DuckDB sees it, as it is for a person pressing Run, and the editor keeps it so it can be corrected.

## What a call refuses

A tool call that names something the page does not have — a filter id, a table id, a column, a route or a language — returns an error that names the offending value, and for an id it lists the ids the matching list tool reports. A missing field, a wrong type or a field the schema does not declare is refused before the page is touched.

## Try it

Start any biac command and open a page with WebMCP available, or load the polyfill in a browser without it:

```sh
bin/biac dev
```

```html
<script src="https://cdn.jsdelivr.net/npm/@w3c/webmcp-polyfill@0.2.2/dist/polyfill.js"></script>
```

Then list the tools the page registered and call one the way an agent would:

```js
const context = document.modelContext;
const tools = await context.getTools();
tools.map((tool) => tool.name);
// ["list_pages", "open_page", "reload_page", "list_filters", "set_filter", ...]

const setFilter = tools.find((tool) => tool.name === "set_filter");
await context.executeTool(setFilter, { id: "region", value: "West" });
// The Region input selects West, ?region=West appears in the URL,
// and the table and charts narrow exactly as choosing West by hand does.
```

A browser with no WebMCP context at all is the normal case for most readers: the page lights up no tools, logs nothing and shows no error.
