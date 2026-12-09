import { browserLocal, type SafeStorage } from "../../../lib/safe-storage";
import { parseColumnLayout, serializeColumnLayout } from "./column-layout";
import type { ColumnLayout } from "./types";

/**
 * Where a table layout lives between visits. One key per page pathname and
 * block name: a reader's layout is page-scoped (two pages may both name a
 * fence `orders`) and independent of the filter query string. Storage
 * failures stay hidden behind `SafeStorage` — a denied `localStorage` costs
 * the reader persistence, never the table.
 */
export interface ColumnLayoutStore {
  read(pagePath: string, name: string): ColumnLayout;
  write(pagePath: string, name: string, layout: ColumnLayout): void;
}

const KEY_PREFIX = "biac.table-columns:";

/**
 * The storage key for one table. Exported so a test or a cleanup can find
 * exactly the keys this feature owns.
 *
 * @example
 * columnLayoutKey("/weekly-review", "orders") // "biac.table-columns:/weekly-review:orders"
 */
export function columnLayoutKey(pagePath: string, name: string): string {
  return `${KEY_PREFIX}${pagePath}:${name}`;
}

/**
 * A layout store over any `SafeStorage`: reads parse tolerantly, writes
 * serialize deterministically, and every access goes through the guarded
 * seam.
 *
 * @example
 * const store = createColumnLayoutStore(browserLocal);
 * store.read("/weekly-review", "orders");
 */
export function createColumnLayoutStore(
  storage: SafeStorage,
): ColumnLayoutStore {
  return {
    read: (pagePath, name) =>
      parseColumnLayout(storage.read(columnLayoutKey(pagePath, name))),
    write: (pagePath, name, layout) =>
      storage.write(
        columnLayoutKey(pagePath, name),
        serializeColumnLayout(layout),
      ),
  };
}

/** The real store: the reader's browser, across tabs and restarts. */
export const browserColumnLayoutStore = createColumnLayoutStore(browserLocal);

/** The page a layout belongs to; "" outside a browser (a story, a test). */
export function currentPagePath(): string {
  return globalThis.location?.pathname ?? "";
}
