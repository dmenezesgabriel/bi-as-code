---
title: The query console
icon: database
sidebar_position: 755
keywords: [console, sql, query, dev, duckdb, ad-hoc, read-only, scratchpad]
---

# The query console

`biac dev` has a query console: one SQL statement against the project's own tables, run in the browser, shown in the app's own table. It is a scratchpad for checking what a page's data really holds — the row a widget counts, the column a filter reads — without editing a page or adding a widget to one.

The console exists only while `biac dev` runs. [Build, preview or serve](/ship/build-preview-serve) the project and `/__biac/console/` renders the not-found page: a build has no console route and ships no console code.

## Open the console

`bin/biac dev` prints its port; open `http://localhost:<port>/__biac/console/` in the tab the dev server already runs in. The console renders inside the app's own chrome — header, sidebar, theme — but it is not a page: no file sits behind it, the header offers no **Edit** link for it, and the sidebar has no entry of its own.

**Tables** beside the editor lists what the console can read: the `sql:` tables `biac.config.ts` declares, plus every page's `sql:` front-matter. The list is read from the whole project when the console opens, so opening the console straight from its own address is enough — the page that declares `orders` never has to be visited first. A name that two places declare keeps its first binding, so a table never changes source depending on which page you looked at last.

## Run a statement

Type one statement in the editor and press **Run**, or `Ctrl-Enter` (`Cmd-Enter` on a Mac) without leaving the editor:

```sql
select region, count(*) as orders from orders group by region order by orders desc
```

**Run** is disabled while the editor is empty and while a query runs; the editor stays editable either way, so the next statement can be typed before the current one answers.

The rows arrive in the app's own table, the one a page's `<Table>` draws: click a header to sort, page through ten rows at a time, hide and reorder columns from **Columns**, and save every row the table holds as `console.csv` with **Download CSV**. Above the table a count line reads `3 rows`.

Each Run replaces the whole result area, and one statement runs at a time. A statement that fails never leaves the previous rows under the new error.

## A long result is capped

The console fetches at most 100 rows, the same cap an agent's `run_query` takes. When the result is longer, the first 100 arrive and the count line says so: `First 100 rows of a larger result`. The pager under the table moves through those 100, not through the rows the cap left out.

Which 100 arrive is the statement's own order — add `order by` when it matters, and narrow the statement with `where`, `group by` or `count(*)` to see the whole answer. An `order by` with `limit` and `offset` reads a later slice of a table too large for the cap.

## When a statement fails

The engine's own message lands in the result area and names what it stopped on — a table, a column, or the syntax:

```text
Catalog Error: Table with name nowhere does not exist
```

The console keeps working: fix the statement and press Run again, and the error goes as the next result lands. A failed statement writes nothing to the project.

## Writes are refused

The console runs one read-only statement: a `SELECT`, or a `WITH` whose body ends in one. Anything else is refused before DuckDB sees it, and the refusal quotes the statement:

```text
Refusing to run SQL: expected a single read-only SELECT or WITH statement, got "delete from orders"
```

A `WITH` body that writes, and two statements separated by a semicolon, are refused the same way. Your project's data is untouched by a refusal, because the engine never ran the statement.

## The console forgets

Reload the tab and the editor is empty again, with `No statement has run.` under it. The console keeps no history and no saved statements. A statement worth keeping goes into a page's `sql` fence or a [query file](/sql/query-files).

## Agent surface

An agent reaches the same screen a person sees, through three tools both surfaces register:

| Action                                              | Tool                      |
| --------------------------------------------------- | ------------------------- |
| Put a statement in the editor, without running it   | `set_console_sql { sql }` |
| Run the statement the editor holds                  | `run_console_query`       |
| Read the statement, the tables, and the last result | `read_console`            |

`run_console_query` takes no SQL, so an agent and the person reading the screen always agree about the last run. `read_console` reports `status` as `empty`, `running`, `rows` or `error`; a rows answer adds `columns`, `rows` and `truncated`, an error answer adds `error`, and the two never arrive together. With no console mounted, all three return an error naming `/__biac/console/`.

The console's route is dev-only, so its tools are too. The dev server's endpoint and its other tools are in [Drive biac dev from an agent](/ship/agent-mcp); the in-browser surface is in [Operate a page from an in-browser agent](/ship/agent-webmcp).

## What the console is not

- **Not in a build.** `biac build`, `biac preview` and `biac serve` have no console route, no console code and no tools. A shipped report gives no viewer a way to run SQL against its data.
- **No schema tree.** Every readable table is one flat list beside the editor. A tree grouped by catalog or source is a later addition; today the result's own columns are the only column list the console shows.
- **No connector picker.** The console reads the project's own DuckDB runtime, the tables a page's widgets read. There is no second database to point it at.
- **No table of its own.** A result is returned to the page; the console never writes it into the project's catalog under a name of its own, so a statement cannot collide with a table a page declares.
