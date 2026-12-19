# @biac/duckdb-extensions

The six DuckDB-WASM extensions biac pins (parquet, httpfs and json, for the `eh` and `mvp` bundles), so `biac dev`, `biac build`, `biac preview` and `biac serve` can serve them from a site's own origin instead of `https://extensions.duckdb.org`.

`@biac/cli` does not depend on this package: install it only in a project whose network blocks the DuckDB extension host, or whose Content-Security-Policy should keep `connect-src 'self'`.

```sh
pnpm add -D @biac/duckdb-extensions
```

With it installed, a biac project resolves the pinned tree from this package, verifies every file against the checksums in the project's biac version, and serves it under `/_duckdb/<revision>/…` — the same bytes and the same paths as before, never from the public host. Without it, duckdb-wasm fetches the extensions from DuckDB's host as biac did before extensions were vendored.

## Contents

`v1.4.3/wasm_eh/` and `v1.4.3/wasm_mvp/` hold one `*.duckdb_extension.wasm` per extension, in the layout DuckDB's custom extension repository expects. `NOTICE` carries DuckDB's MIT licence.
