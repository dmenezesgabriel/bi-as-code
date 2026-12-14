/**
 * The browser-facing URL of a declared PostgreSQL source's snapshot, relative
 * to the deployment base. Dev serves it from this path and build writes it
 * under `__biac/sources/`, so `configModuleSource` and both servers share one
 * encoding.
 *
 * @example
 * postgresSnapshotUrl("sales eu/2026"); // → "__biac/sources/sales%20eu%2F2026.duckdb"
 */
export function postgresSnapshotUrl(name: string): string {
  return `__biac/sources/${encodeURIComponent(name)}.duckdb`;
}
