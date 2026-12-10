import { useState } from "react";
import { EMPTY_COLUMN_LAYOUT, reconcileColumnLayout } from "./column-layout";
import {
  browserColumnLayoutStore,
  currentPagePath,
  type ColumnLayoutStore,
} from "./column-layout-storage";
import type { ColumnLayout } from "./types";

/**
 * The reading and writing side of a table's layout: reads the page-scoped
 * stored layout once on mount, reconciles it with the columns the result has
 * now, and writes every reader move back through the same seam. A layout of
 * `EMPTY_COLUMN_LAYOUT` means "as authored".
 */
export interface ColumnLayoutControl {
  readonly layout: ColumnLayout;
  /** Applies one reader move and persists the result. */
  update(change: (layout: ColumnLayout) => ColumnLayout): void;
  /** Returns every column, the authored order and automatic widths. */
  reset(): void;
}

/**
 * Binds one table's layout to storage. `name` is the block the table renders
 * (two blocks on a page keep separate layouts) and `ids` the columns the
 * result returned now, which decides what reconciliation keeps. The default
 * store is the browser's; tests pass their own.
 *
 * @example
 * const { layout, update } = useColumnLayout("orders", ["region", "amount"]);
 * update((current) => toggleColumnHidden(current, "region"));
 */
export function useColumnLayout(
  name: string,
  ids: readonly string[],
  store: ColumnLayoutStore = browserColumnLayoutStore,
): ColumnLayoutControl {
  const [pagePath] = useState(currentPagePath);
  const [stored, setStored] = useState(() => store.read(pagePath, name));
  const layout = reconcileColumnLayout(stored, ids);

  const write = (next: ColumnLayout): void => {
    setStored(next);
    store.write(pagePath, name, next);
  };

  return {
    layout,
    update: (change) => write(change(layout)),
    reset: () => write(EMPTY_COLUMN_LAYOUT),
  };
}
