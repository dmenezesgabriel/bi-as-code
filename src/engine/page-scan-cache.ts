import {
  createPageDiscoveryCache,
  type PageDiscoveryCache,
} from "./discover-pages.js";
import {
  createPageSqlBlocksCache,
  type PageSqlBlocksCache,
} from "./page-sql-blocks.js";

/** Per-file dev caches for page discovery and SQL-block scans. */
export interface PageScanCache {
  readonly pages: PageDiscoveryCache;
  readonly sqlBlocks: PageSqlBlocksCache;
}

/**
 * Creates the per-file page caches one dev server reuses across saves, so a
 * one-page edit re-reads that page instead of every page's front-matter and
 * SQL fences.
 *
 * @example
 * const cache = createPageScanCache();
 * discoverPages(root, cache.pages);
 * pageSqlBlocks(root, "pages/index.md", cache.sqlBlocks);
 */
export function createPageScanCache(): PageScanCache {
  return {
    pages: createPageDiscoveryCache(),
    sqlBlocks: createPageSqlBlocksCache(),
  };
}
