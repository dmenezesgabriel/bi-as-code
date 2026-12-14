# ADR-0046 — A PostgreSQL source is snapshotted into a DuckDB file while credentials stay in Node

Status: accepted
Date: 2026-12-14

## Context

`ADR-0045` added `sources` to `biac.config.ts` with one entry shape, `{ url }`, a remote DuckDB database the browser can attach read-only. A PostgreSQL database cannot be reached the same way: the browser has no raw TCP socket for the PostgreSQL wire protocol, and the duckdb-wasm 1.32.0 bundle (DuckDB v1.4.3) has no distributable PostgreSQL extension — `https://extensions.duckdb.org/v1.4.3/wasm_eh/postgres.duckdb_extension.wasm` and `https://extensions.duckdb.org/v1.4.3/wasm_mvp/postgres.duckdb_extension.wasm` both answer `404` (measured 2026-12-14).

At the same time `ADR-0005` requires every page query to run in DuckDB-WASM in the browser and `ADR-0008` requires `biac build` to emit a static site. A PostgreSQL credential must not be published in a built report the way a signed remote URL is: the URL carries a user name and password, and the connection is only needed by the process that runs `biac dev` or `biac build`.

A static report can still read PostgreSQL if the engine copies the declared schema into a database file the browser already knows how to attach. Measured on 2026-12-14 with duckdb-wasm 1.32.0's node blocking bindings: creating a database file through the default filesystem, then reopening that file after `registerFileURL(path, path, 1, true)` and running `ATTACH`, `CREATE TABLE`, `CHECKPOINT`, `DETACH` produces one self-contained `.duckdb` file (`536,576 B` for a two-row fixture) with no `.wal`, and a fresh node engine attaches a copy and reads its rows. Without the second direct-IO phase, `CHECKPOINT` writes the header at end-of-file and the file is unreadable without its WAL.

## Decision drivers

- The browser query engine stays DuckDB-WASM; a page's SQL reads `warehouse.orders` with no new widget or query path (`ADR-0005`).
- `biac build` output contains no connection string and no server runtime (`ADR-0008`).
- A PostgreSQL URL carries a password, so it must not be serialized into `virtual:biac-config` or published in `build/`.
- The existing `sources` map is the one declaration point, so a second source kind is additive to its entry shape, not a new configuration file.
- Static files are the only runtime data a built report has; a snapshot is a data artifact, like a `data/` file.

## Options considered

| Option                                                                                           | Pro                                                                                                         | Con                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Browser connects to PostgreSQL directly                                                          | Live queries, no snapshot step                                                                              | No WebAssembly PostgreSQL extension for our DuckDB version (measured 404), no raw TCP transport in the browser, and the password would ship to viewers |
| A `biac serve`/dev query proxy that holds the connection and returns rows                        | Live queries; credentials stay in Node                                                                      | Adds the server-side query lane `ADR-0005` ruled out, and `biac build` cannot use it without a server at runtime                                       |
| Snapshot the declared schema at dev/build into one DuckDB file attached read-only in the browser | Static build works; browser reuses the existing attach path; credentials stay in Node; query path unchanged | Data is a copy and can be stale until refresh; large schemas require a full read at snapshot time                                                      |
| Require every author to write a data loader that queries PostgreSQL                              | No engine feature; works today with any package                                                             | No declarative source, no shared credential/type/error handling, and each page needs its own query program                                             |

## Decision

`biac.config.ts`'s `sources` map accepts a second entry shape beside the unchanged `{ url }`:

```ts
sources: {
  warehouse: {
    postgres: {
      url: process.env.BIAC_POSTGRES_URL, // postgres:// or postgresql:// from .env/environment
      schema: "public", // optional, defaults to public
    },
  },
}
```

The connection URL is read in Node (`.env` is already loaded by the CLI) and is never sent to the browser. The engine opens a read-only `REPEATABLE READ` transaction with `pg`, lists tables/views/materialized views/partitioned/foreign tables in the configured schema, reads their columns and rows, and writes one checked DuckDB database file per source using the two-phase duckdb-wasm node blocking recipe measured above. Common scalar types map to DuckDB types; unsupported columns are read as text so one exotic type does not fail a snapshot. Errors name the source and redact userinfo from the URL.

`virtual:biac-config` translates a PostgreSQL entry into the browser's existing `RemoteSource` shape with the internal snapshot URL `__biac/sources/<source-name>.duckdb`; the browser attaches that file read-only through `sourceAttachments` exactly as it attaches a `{ url }` DuckDB source, so page SQL addresses tables by the source name (`warehouse.orders`).

In `biac dev`, the snapshot route `/__biac/sources/<name>.duckdb` creates the snapshot on first request for the current dev-server process/config and serves it with byte ranges; a failed snapshot answers plain-text `500` and the widget attach error shows that reason. `biac build` snapshots every declared PostgreSQL source fresh in `buildStart` (a failure fails the build before output is written) and copies the finished files to `build/__biac/sources/<name>.duckdb`, with no `.wal`; `biac preview` and `biac serve` serve them as static files under `base`.

## Consequences

- Queries run in DuckDB-WASM against a copy; PostgreSQL is read only when the snapshot is taken. Dev data is as fresh as the dev-server process (editing the config or restarting refreshes it); a built report is as fresh as its last build. Documentation states this.
- Credentials stay in the Node process and are absent from `virtual:biac-config` and `build/`. The snapshot data itself is published like any other report data, so a source should be granted read access only to rows intended for viewers.
- The browser cannot use PostgreSQL-specific SQL that DuckDB does not implement; the source is a PostgreSQL-to-DuckDB snapshot, not a PostgreSQL dialect driver.
- Numeric/decimal values become DuckDB `DOUBLE` (matching the existing numeric normalisation), unsupported/array types become text, and identifier names are quoted; precision-sensitive analytical schemas should shape views in PostgreSQL before declaration.
- One schema per source; multiple schemas, table allowlists, streaming large tables and incremental refresh are additive changes to the same entry and snapshot writer, not a new source mechanism.
- `sourceAttachments` and the wire `RemoteSource { url }` shape stay unchanged; a future source kind adds an entry shape and an engine snapshot/attach strategy without editing the query reader.
