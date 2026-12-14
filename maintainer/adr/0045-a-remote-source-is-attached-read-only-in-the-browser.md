# ADR-0045 — A remote source is declared in `biac.config.ts` and attached read-only in the browser

Status: accepted
Date: 2026-12-14

## Context

`ADR-0005` fixed the query engine in the browser and said a warehouse connector would be "an additional source kind, not a different engine location". A report can now read only the project's own `data/` files. A team whose data lives in a DuckDB database file behind object storage had no way to declare it, and the natural workaround — committing the file, or pasting a token into `biac.config.ts` — puts either the data or a credential in the repository.

The constraint that shapes every option is that `biac build` emits a static site (`ADR-0008`): there is no server at runtime, so any value the browser needs to reach the source must be in the built files.

Measured in the browser before this decision (`@duckdb/duckdb-wasm` 1.32.0, `select version()` → `v1.4.3`): `ATTACH 'http://…/demo.duckdb' AS remote (READ_ONLY)` completes in 126–211 ms, a URL carrying a query string attaches the same way, a query through the catalog runs in 15 ms, and the attachment is visible from another connection of the same instance — so one attach serves the whole connection pool. A second `ATTACH` of the same name fails with `database with name "remote" already exists`, and `DETACH` removes the catalog for every connection.

## Decision drivers

- A static build has no runtime that can hold a secret on the reader's behalf.
- `process.env` is already the mechanism for `biac serve`'s `BIAC_BASIC_USER` and `BIAC_BASIC_PASSWORD`, so reusing it keeps one credential story.
- `biac.config.ts` is evaluated in Node, so reading the environment there needs no new API, helper or dependency.
- The native DuckDB way to address a remote database is a catalog name, so a page's SQL can read `warehouse.orders` without any change to `sql:` or to a widget's `data="…"` reference.

## Options considered

| Option                                                                                   | Pro                                                          | Con                                                                                                                                                                |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Resolve the URL from `process.env` in `biac.config.ts` and ship it in the browser config | No new mechanism, no dependency, works in a static build     | The URL — and any signature inside it — is readable by anyone who loads the report                                                                                 |
| A dev/serve proxy that injects the credential                                            | The credential never leaves the Node process                 | No static build can use it; it creates the server-side SQL path `ADR-0005` ruled out; a proxy cannot answer a root-relative attach from a different origin cleanly |
| Snapshot the source at build into a `data/` file (the data-loader model)                 | The browser never learns the URL, and the build stays static | The dev server cannot run it without a second engine, and the reader sees stale data until the next build                                                          |
| Require the viewer to paste a token                                                      | No credential in any artifact                                | Not a report; every reader needs warehouse credentials, and no reference product asks this                                                                         |

## Decision

`biac.config.ts` gains a `sources` map: one object entry per source, keyed by the catalog name the page will use, `{ url }` where `url` is an absolute `http`/`https` URL — read from the environment, for example `process.env.BIAC_WAREHOUSE_URL`. The engine validates each entry once, rejects a URL that carries user info (`https://user:pass@host`) so a password cannot be smuggled into a tracked file, and serves the resolved map to the browser through `virtual:biac-config`.

The browser attaches each declared source once, when the engine opens, with `READ_ONLY`, and every query then addresses it by its catalog name.

The CLI loads `<project>/.env` when it exists, without overriding a variable that is already set, so an author keeps the value in an untracked file and a deployment keeps using its own environment.

**The exposure is part of the decision.** In a built report the URL is readable by every viewer and can be used to query the source directly. The supported answers are a read-only credential and a short-lived signed URL; the documentation must say so where the feature is documented. A team that needs the credential to stay private needs `biac serve` behind its own network boundary, or a snapshot — not this source kind.

## Consequences

- No tracked file needs a credential; `.env` is the documented place, and `.gitignore` ignores it.
- One attach serves the pool, so a page that reads a source pays 126–211 ms once per engine instance, not per connection and not per query.
- A source is read-only. Writing stays impossible, which matches what a report is.
- duckdb-wasm cannot send HTTP request headers, so a host that demands a bearer token cannot be read; a URL-carried credential is the only mechanism, and the docs must not promise bearer auth.
- A second source kind (a PostgreSQL source, a MotherDuck share) is a new entry shape and a new attach strategy, not a change to the reader path: the config entry is an object precisely so this stays additive.
- `virtual:biac-config` now carries a value that may be a credential. Any future tooling that dumps or logs that module inherits the obligation to redact a URL's query string.
