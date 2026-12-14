# SL-089 — A project declares a remote DuckDB source and a page query reads it

Milestone: Phase 15 — Connectors · State: in-progress · Depends on: — · Closes: —

## Outcome

An author declares `sources: { warehouse: { url } }` in `biac.config.ts`, reading the URL from an environment variable, and a page's ` ```sql ` fence queries `warehouse.orders` in the browser — with no credential written into any tracked file.

## Demo

1. Cold start: `cp .env.example .env` and put a URL in `BIAC_WAREHOUSE_URL`, then `bin/biac dev`; open `http://localhost:5175/warehouse/`. The reference page is `bin/biac dev docs` → `/sql/remote-sources`.
2. The page shows a table and a chart whose SQL reads `warehouse.orders`; `curl -s 'http://localhost:5175/data' -o /dev/null -w '%{http_code}'` and `grep -rn "BIAC_WAREHOUSE_URL" pages/ docs/` show nothing but the variable name.
3. Set `BIAC_WAREHOUSE_URL=http://localhost:5175/data/missing.duckdb` (a host that answers 404), reload: every widget on the page shows an inline error naming source `warehouse` and the host, with the query string redacted, and the rest of the page still renders.
4. `bin/biac build` then `bin/biac preview`: the same page renders from the built site, with no server process beyond the static preview.
5. `git grep -n "md:\\|X-Amz-Signature\\|duckdb_token"` returns no tracked hit.

## Who else implements this

| Repo      | Has it  | Entry points                                                                                                                                | Approach in one line                                                                                                            |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | FULL    | `core/src/connectors/motherduck/connection-schema.ts`, `core/src/connectors/motherduck/credentials.ts`, `cli/src/lib/server/run-query.ts`   | A per-warehouse connector config (token included) feeds a server-side query engine; the browser only ever receives rows.        |
| framework | PARTIAL | `src/duckdb.ts`, `docs/data-loaders.md`, `src/client/stdlib/duckdb.js`                                                                      | DuckDB extensions are vendored at build; a credentialed source is a build-time data loader snapshot, never a live browser read. |
| mosaic    | PARTIAL | `packages/mosaic/core/src/connectors/{Connector,wasm,NodeConnector,rest}.ts`, `packages/server/README.md`, `dev/notebooks/motherduck.ipynb` | A Node DuckDB attaches the remote database and answers over a socket/REST; the browser connector is a client of that server.    |
| streamlit | FULL    | `lib/streamlit/connections/{base_connection,sql_connection,snowflake_connection}.py`                                                        | A connection object holds server-side secrets; every query executes in the Python process.                                      |

**Count:** 2 of 4 implement a live remote database connector, 2 snapshot at build; **0 of 4 attach a remote database from the browser.** All four keep the credential and the execution in a server process. That absence is the disagreement this slice has to decide, and it decides it with ADR-0005: our product's defining constraint is a static build with the engine in the bundle, so the credential is read from the environment by the engine at dev/build and the attach happens in the browser. Nobody else does it, so nothing here can be copied for that part; the parts we can copy are the config shape (`evidence`) and the credential-file hygiene (`evidence`, `streamlit`).

## Implementation inventory

### evidence

| Concern                        | Files                                                                                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `core/src/connectors/connection-schema.ts` (field metadata, `secret: true`), `core/src/connectors/motherduck/connection-schema.ts` (token, database, host, schemas allowlist)                |
| Pipeline / execution           | `core/src/connectors/motherduck/resolve.ts` (config → execution credentials), `core/src/connectors/warehouse-mode.ts` (the connector union)                                                  |
| Client / state                 | `cli/src/lib/server/run-query.ts` (the browser posts SQL; the server holds the connection)                                                                                                   |
| UI entry point                 | none in this clone — connections are configured in Studio or `connection.yaml`                                                                                                               |
| Persistence of state           | `connection.yaml` per source; `.gitignore` line 8 (`.env`, `.env.*`, `!.env.example`), `cli/test-environment/.gitignore` line 1 (`connection.yaml`)                                          |
| Empty / error / loading states | `core/src/connectors/enrich-warehouse-error.ts` (warehouse error → a message for the reader), `core/src/connectors/connection-placeholder.ts` (refuses an unfilled `<placeholder>` template) |
| Accessibility specifics        | none — no browser surface                                                                                                                                                                    |
| Edge cases it handles          | `core/src/connectors/schema-allowlist.ts` (schema visibility), region-specific `host` for MotherDuck, a template value never plausibly real                                                  |

### framework

| Concern                        | Files                                                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `src/duckdb.ts` `DUCKDB_CORE_EXTENSIONS` / `DUCKDB_CORE_ALIASES` (what wasm may load; `postgres: true`, no `motherduck` entry)          |
| Pipeline / execution           | `docs/data-loaders.md` — "data loaders run only during build, so your users don't need direct access to your data warehouse"            |
| Client / state                 | `src/client/stdlib/duckdb.js` (`registerTable`, one `AsyncDuckDB` per page), `docs/lib/duckdb.md` (`DuckDBClient.of`, `DuckDBConfig`)   |
| UI entry point                 | none — `DuckDBClient.of` is called from page code                                                                                       |
| Persistence of state           | `.env` read by the loader process at build; the output file is what ships                                                               |
| Empty / error / loading states | loader exit code fails the build; a failed fetch inside a cell renders the cell's error                                                 |
| Accessibility specifics        | none                                                                                                                                    |
| Edge cases it handles          | extension aliases (`postgres_scanner` → `postgres`, `https` → `httpfs`), extension vendor/serve path, `castBigIntToDouble` query option |

### mosaic

| Concern                        | Files                                                                                                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `packages/mosaic/core/src/connectors/Connector.ts` (the `query` request union: arrow / exec)                                                                                              |
| Pipeline / execution           | `packages/mosaic/core/src/connectors/NodeConnector.ts` (in-process Node DuckDB), `dev/notebooks/motherduck.ipynb` (`ATTACH 'md:_share/…' AS share`, then table references `share.gaia_…`) |
| Client / state                 | `packages/mosaic/core/src/connectors/wasm.ts` (browser DuckDB), `packages/mosaic/core/src/connectors/rest.ts` (browser → server)                                                          |
| UI entry point                 | the spec's `data.from` names the table (`dev/notebooks/motherduck.ipynb` rewrites it to `share.gaia_sample_…`)                                                                            |
| Persistence of state           | credentials live in the server process; `packages/server/README.md` documents the server postures                                                                                         |
| Empty / error / loading states | `rest.ts` throws `Query failed with HTTP status <n>: <body>`                                                                                                                              |
| Accessibility specifics        | none                                                                                                                                                                                      |
| Edge cases it handles          | one connector interface, four transports; sharing one catalog name across tables (`share.` prefix)                                                                                        |

### streamlit

| Concern                        | Files                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| Data model / schema            | `lib/streamlit/connections/base_connection.py` (connection factory, `_secrets` source) |
| Pipeline / execution           | `lib/streamlit/connections/sql_connection.py`                                          |
| Client / state                 | `lib/streamlit/connections/retry_util.py`                                              |
| UI entry point                 | none — the app calls the connection in Python                                          |
| Persistence of state           | `.streamlit/secrets.toml`, named at `lib/streamlit/user_info.py` line 159              |
| Empty / error / loading states | connection retry policy (`retry_util.py`); errors surface as the app's exception       |
| Accessibility specifics        | none                                                                                   |
| Edge cases it handles          | several secret sources (file, env, manager) with one precedence order                  |

**Where they disagree:** evidence and streamlit execute server-side and never expose a credential to the client; framework and mosaic snapshot or proxy. None lets the browser reach the database. Our choice is stated in `Deviations`.

## Trade-offs and what we adopt

| Axis                       | Options seen (repo → approach)                                                                                      | Trade-off                                                                                          | Our choice, and why                                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where the credential lives | evidence → `connection.yaml` + `.env` (server); streamlit → `secrets.toml` (server); framework → loader env (build) | Server-side keeps it out of every client, but needs a server at runtime                            | `process.env` read by `biac.config.ts` in Node; the config is already evaluated in the engine, so no new mechanism and no tracked secret                                                      |
| Where SQL executes         | evidence/streamlit → server; mosaic → Node server for remote, wasm for local; framework → wasm                      | Server reaches any database; wasm keeps the static build                                           | wasm, per ADR-0005: a remote source is "an additional source kind, not a different engine location"                                                                                           |
| Live read vs snapshot      | framework → snapshot at build; evidence/mosaic → live                                                               | Snapshot is unattackable and fast, but stale; live is current, but the client must reach the host  | Live read-only attach; the reader sees current data, and `CREATE TABLE AS` remains available for authors who want a snapshot                                                                  |
| Source config shape        | evidence → one file per source with typed fields; mosaic → a connector object chosen in code                        | A file per source is discoverable but is a second config system                                    | A `sources` map in `biac.config.ts`, one object entry per source (`{ url }`) — the milestone already queues a second kind (SL-090), so the entry is an object from day one, not a bare string |
| Naming the source in SQL   | mosaic → catalog prefix (`share.gaia_sample_…`); evidence → a `source:` prefix in the SQL                           | A catalog prefix is native DuckDB and needs no rewrite                                             | The declared name becomes the catalog name: `warehouse.orders`; `sql:` and `<Table data="…">` are untouched                                                                                   |
| MotherDuck                 | evidence → Postgres wire, server-side; mosaic → Node `ATTACH 'md:'`; framework/streamlit → absent                   | `md:` needs `@motherduck/wasm-client`, a second DuckDB wasm build loaded from `app.motherduck.com` | Out of scope here; own slice. Evidence and reasons in `Deviations`.                                                                                                                           |

## Gap analysis — what we already have vs the references

| Concern                          | Ours today (file)                                                                                                                                                                 | Best reference (file)                                          | Gap                                                                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A declared project-wide source   | absent — `CONFIG_KEYS` in `src/engine/biac-config.ts` accepts `title, theme, nav, sql, interpreters, layout, directories, brand, embed, base`; any other key throws               | `evidence/core/src/connectors/motherduck/connection-schema.ts` | ABSENT. `sources` is an unknown key today, so a `biac.config.ts` naming one fails at load.                                         |
| A validated URL / typed source   | absent — `sqlTableMap` (`src/engine/sql-frontmatter.ts`) is the only source validator and accepts `data/` paths only                                                              | `evidence/core/src/connectors/connection-schema.ts`            | ABSENT. No shape parses a URL, so nothing can reject a bad one with the offending value.                                           |
| The browser reaching a remote DB | absent — `registerSource` (`src/web/src/features/data/register-source.ts`) registers only `data/…` file URLs and `CREATE OR REPLACE TABLE`                                        | `mosaic/dev/notebooks/motherduck.ipynb`                        | ABSENT. No `ATTACH` exists anywhere in `src/`.                                                                                     |
| Credential from the environment  | partial — `src/cli/basic-auth.ts` reads `BIAC_BASIC_USER`/`BIAC_BASIC_PASSWORD` from `process.env` at request time, but nothing loads a `.env` and `.gitignore` has no `.env` row | `evidence/.gitignore` lines 8–10                               | PARTIAL. `process.env` is read, `.env` is never loaded, and a `.env` a reader creates today is untracked-by-accident, not by rule. |
| Error naming the source          | partial — `registerSource`'s `diagnoseUnreadable` names a URL and its HTTP status; the fail path is file-shaped                                                                   | `evidence/core/src/connectors/enrich-warehouse-error.ts`       | PARTIAL. Nothing names a config-declared source, and nothing redacts a signed URL's query string.                                  |
| Docs of the source kind          | absent — `docs/pages/sql/` holds `data-loaders.md`, `query-files.md`, `sql-tables-and-fences.md` and no remote-source page                                                        | `framework/docs/data-loaders.md`                               | ABSENT.                                                                                                                            |

The ledger claims nothing for this capability, so no `shipped` claim is at risk.

## Deviations

- **The browser, not a server, attaches the source.** Every reference keeps execution server-side; we cannot, because the built report is static (`ADR-0005`). This is the slice's central deviation and is why nothing in the implementation inventory can be copied for the attach itself.
- **The resolved URL ships in the browser config.** A static build has nowhere else to keep a value the browser must use. Anyone who loads a built report can read it and query the source directly. This is inherent, not incidental, and is recorded in `ADR-0045`; the docs must say it plainly, and signed URLs / read-only credentials are the supported answer.
- **`md:` (MotherDuck) is not in this slice.** `@motherduck/wasm-client` is a second DuckDB wasm build that fetches its assets from `https://app.motherduck.com` and requires `mdToken` in the page: a second engine, contradicting ADR-0005's "one engine, one dialect", and a second bundle against the entry-chunk budget. Its own slice owns it; this PRD's measurement stands as the evidence for that decision.
- **No HTTP auth header support.** duckdb-wasm cannot send request headers (duckdb-wasm#1967), so a private source is supported only through a credential carried by the URL (a signed URL) or a CORS-open host. Not a limitation we can lift in this slice.

## Open decisions

None — both were settled with evidence in the session that wrote this PRD, and are recorded in `ADR-0045`:

- Credential model: resolved from `process.env` at dev/build (option A), not a dev/serve proxy (option B, which contradicts ADR-0005's "no server code paths for SQL" and leaves no static build).
- Demo source: a small real `data/warehouse.duckdb` in the example project, overridable by `BIAC_WAREHOUSE_URL`, plus an e2e that serves the same file from a second origin. A public CORS-enabled `.duckdb` host was searched for and not found; the one sample tested (`https://www.timestored.com/sqlnotebook/files/duckdb-demo.duckdb`, 4,993,024 B) sends no `Access-Control-Allow-Origin`.

## Measured evidence (duckdb-wasm 1.32.0, `select version()` → `v1.4.3`, headless Chromium against `bin/biac dev`)

| Measurement                                                                   | Result                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ATTACH 'http://127.0.0.1:8901/demo.duckdb' AS remote (READ_ONLY)`            | works, 126–211 ms                                                                                                                                                                                                   |
| `ATTACH` with a query string (`?X-Amz-Signature=abc123`)                      | works — the signed-URL shape is attachable                                                                                                                                                                          |
| `SELECT … FROM remote.companies`                                              | 15 ms; `UBS 37685.836068547986`, `Paypal 31509.14985787617`, `Microsoft 13795.08709373977`                                                                                                                          |
| the same query again                                                          | 18 ms                                                                                                                                                                                                               |
| `CREATE TABLE AS FROM remote.companies`, then a local re-query                | 4 ms, then 5 ms                                                                                                                                                                                                     |
| attached on connection A, queried from connection B                           | visible — the catalog is instance-global, so **one attach at boot** serves the 4-connection pool                                                                                                                    |
| second `ATTACH` with the same name                                            | `Binder Error: Failed to attach database: database with name "remote" already exists`                                                                                                                               |
| `DETACH remote` on connection A, then a query on B                            | catalog gone — detach is global too, so a re-attach must detach first                                                                                                                                               |
| a `.duckdb` written by the node blocking bindings, `CHECKPOINT` then `DETACH` | the main file holds the data blocks but **not the catalog**: the browser attaches it and sees an empty database, so the `.wal` beside it is part of the database state and must be served too (measured 2026-12-14) |

Upstream limits, each fetched in this session: no HTTP auth headers (https://github.com/duckdb/duckdb-wasm/issues/1967), CORS enforced by the browser not DuckDB (https://duckdb.org/docs/1.5/clients/wasm/troubleshoot), native-format cached reads over HTTP can be corrupted (https://github.com/duckdb/duckdb-wasm/issues/1957), http:// can be malformed to https://http (https://github.com/duckdb/duckdb-wasm/issues/2118), and the MotherDuck wasm client is a separate library with an `mdToken` (https://motherduck.com/docs/sql-reference/wasm-client/).

## Surface

| Layer  | Files                                                                                                                                                                                                                                                                           |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | `src/engine/source-map.ts` (new: the one parser), `src/engine/biac-config.ts` (`CONFIG_KEYS`, `DEFAULTS`, `toProjectConfig`), `src/engine/config-module.ts` (serve `sources`), `src/cli/project-env.ts` (new: `.env` loading), `src/cli/commands/web-project.ts` (call it once) |
| client | `src/contract/config.ts` (`RemoteSource`, `SourceMap`, `BiacConfig.sources`), `src/web/src/features/data/duckdb-live.ts` (attach at boot), `src/web/src/features/data/attach-source.ts` (new)                                                                                   |
| ui     | none new; the error state is the existing widget error surface naming source, host and status                                                                                                                                                                                   |
| tests  | `src/engine/source-map.unit.test.ts`, `src/engine/source-map.property.test.ts`, `src/engine/biac-config.unit.test.ts`, `src/cli/project-env.unit.test.ts`, `src/web/src/features/data/attach-source.unit.test.ts`, `test/e2e-browser/remote-source.spec.ts`                     |

## Tasks

- [x] T1 — `sources` reaches the browser and `.env` feeds it: `sourceMap` parses each entry (object with a `url` that is absolute http/https, no user info, unknown keys rejected with the offending value), `biac-config` accepts the key, `config-module` serves it, and `resolveProjectRoot` loads `<project>/.env` without overriding a variable already set. RED first: a config naming `sources` fails today with "unknown key". No screen changes.
- [x] T2 — the browser attaches: `src/web/src/features/data/attach-source.ts` turns one `RemoteSource` into `ATTACH <url> (READ_ONLY)` with the name quoted by `identifier()` and the URL by a string literal, memoized per engine, detach-then-attach on refresh, and an error that names the source, the host and the HTTP status with the query string redacted; `duckDbLive` runs it when the engine opens. Unit tests against `FakeDuckDb`; `test/e2e-browser/remote-source.spec.ts` serves a real `.duckdb` from a second origin.
- [x] T3 — the example proves it: `pages/warehouse.md`, `data/warehouse.duckdb`, `sources: { warehouse: { url: process.env.BIAC_WAREHOUSE_URL ?? "data/warehouse.duckdb" } }` in `biac.config.ts`, a second URL form in the e2e; `docs/pages/sql/remote-sources.md` plus a `sources` row in `docs/pages/pages/biac-config.md`, and `.env.example`.
- [ ] T4 — the demo a human runs: the `Demo` steps above, end to end, with `playwright-cli` on `bin/biac dev` and on `bin/biac build` + `bin/biac preview`: table and chart render, the unreachable-source error names the source, console clean, entry chunk still ≤ 350 kB.

## Out of scope

- MotherDuck (`md:`): its own slice, `@motherduck/wasm-client` as a second engine — reasons in `Deviations`.
- PostgreSQL and other warehouses: SL-090.
- HTTP header / bearer auth: impossible in duckdb-wasm (#1967); a signed URL is the supported mechanism.
- Build-time snapshotting of a remote source, and any server-side query lane: contradicts ADR-0005's consequences.
- S3 keys and `httpfs` `SET` options; a viewer-supplied token prompt.
