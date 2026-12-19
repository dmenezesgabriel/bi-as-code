/**
 * The build flags `biac dev` and `biac build` inject through the pipeline's
 * vite plugin. `BIAC_DUCKDB_EXTENSIONS` is `true` when the project installs
 * `@biac/duckdb-extensions`, so the SPA installs the pinned extensions from
 * the site's own origin instead of DuckDB's host.
 */
interface ImportMetaEnv {
  readonly BIAC_DUCKDB_EXTENSIONS?: boolean;
}
