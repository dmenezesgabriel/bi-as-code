import type { ManifestPageEntry } from "@contract/manifest";
import type { SqlTableMap } from "../pages/types";

/**
 * Every table the query console can read: the project's own `sql:` tables
 * plus each page's, because the console is opened cold from its own URL —
 * no page's registration has run — while a reader expects the project's
 * tables to answer. A name bound twice keeps its first binding (the
 * project's, then the manifest's page order), so a table never changes
 * source with whichever page was visited last.
 *
 * @example
 * consoleTables({ shared: "data/shared.parquet" }, [
 *   { route: "/", file: "pages/index.md", isIndex: true, sqlTables: { orders: "data/orders.parquet" } },
 * ]);
 * // → { shared: "data/shared.parquet", orders: "data/orders.parquet" }
 */
export function consoleTables(
  projectTables: SqlTableMap,
  pages: readonly ManifestPageEntry[],
): SqlTableMap {
  const tables: SqlTableMap = { ...projectTables };
  for (const page of pages) {
    for (const [name, source] of Object.entries(page.sqlTables ?? {})) {
      tables[name] ??= source;
    }
  }
  return tables;
}
