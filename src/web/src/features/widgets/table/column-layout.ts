import type { ColumnLayout } from "./types";

/**
 * The table's column layout as a pure value: reconciliation against the
 * columns a query actually returned, then the reader's four moves — hide,
 * show, reorder, resize — each a small function so the UI holds no rule of
 * its own. `order` covers every returned column, hidden ones included, so
 * showing a column again puts it back where the reader left it.
 */

export const EMPTY_COLUMN_LAYOUT: ColumnLayout = {
  order: [],
  hidden: [],
  widths: {},
};

/** The narrowest a reader may drag a column; a header stays readable. */
export const MIN_COLUMN_WIDTH = 60;

/** The widest a reader may drag a column without burying its neighbours. */
export const MAX_COLUMN_WIDTH = 640;

/** One ArrowLeft/ArrowRight on a resize divider, in pixels. */
export const COLUMN_WIDTH_STEP = 16;

const UNORDERED = (a: string, b: string): number => {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};

function unique(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

function clampWidth(width: number): number {
  return Math.min(
    MAX_COLUMN_WIDTH,
    Math.max(MIN_COLUMN_WIDTH, Math.round(width)),
  );
}

function knownWidths(
  widths: Readonly<Record<string, number>>,
  known: ReadonlySet<string>,
): Record<string, number> {
  const kept: Record<string, number> = {};
  for (const [id, width] of Object.entries(widths)) {
    if (known.has(id) && Number.isFinite(width)) kept[id] = clampWidth(width);
  }
  return kept;
}

/**
 * Fits a stored layout to the columns a result returned now: drops ids that
 * are gone from `order`, `hidden` and `widths`, and appends columns new to
 * the result after the ones the reader already placed. New columns join the
 * end visible, so a query that gains a column never hides it by accident.
 *
 * @example
 * reconcileColumnLayout({ order: ["b"], hidden: [], widths: {} }, ["a", "b"])
 * // { order: ["b", "a"], hidden: [], widths: {} }
 */
export function reconcileColumnLayout(
  layout: ColumnLayout,
  ids: readonly string[],
): ColumnLayout {
  const known = new Set(ids);
  const placed = unique(layout.order.filter((id) => known.has(id)));
  const placedSet = new Set(placed);
  const added = ids.filter((id) => !placedSet.has(id));
  return {
    order: [...placed, ...added],
    hidden: unique(layout.hidden.filter((id) => known.has(id))),
    widths: knownWidths(layout.widths, known),
  };
}

/**
 * The ids the table shows, in layout order. A reconciled layout lists every
 * result column, so this is the order a `<table>` renders and exports.
 *
 * @example
 * visibleColumnIds({ order: ["a", "b"], hidden: ["b"], widths: {} }) // ["a"]
 */
export function visibleColumnIds(layout: ColumnLayout): string[] {
  const hidden = new Set(layout.hidden);
  return layout.order.filter((id) => !hidden.has(id));
}

/**
 * Hides a shown column, or shows a hidden one in its remembered place. An
 * id the layout does not list is ignored, never appended — reconciliation is
 * the one place new columns enter.
 *
 * @example
 * toggleColumnHidden(EMPTY_COLUMN_LAYOUT, "region").hidden // ["region"]
 */
export function toggleColumnHidden(
  layout: ColumnLayout,
  id: string,
): ColumnLayout {
  if (!layout.order.includes(id)) return layout;
  const hidden = layout.hidden.includes(id)
    ? layout.hidden.filter((held) => held !== id)
    : [...layout.hidden, id];
  return { ...layout, hidden };
}

/**
 * Moves one column to `toIndex` in the full order, hidden columns included.
 * The index clamps to the order's ends, so an arrow button at an edge and a
 * drag past the last row both land somewhere real.
 *
 * @example
 * moveColumn({ order: ["a", "b"], hidden: [], widths: {} }, "b", 0).order // ["b", "a"]
 */
export function moveColumn(
  layout: ColumnLayout,
  id: string,
  toIndex: number,
): ColumnLayout {
  const from = layout.order.indexOf(id);
  if (from < 0) return layout;
  const order = [...layout.order];
  const [moved] = order.splice(from, 1);
  const to = Math.min(Math.max(0, Math.trunc(toIndex)), order.length);
  order.splice(to, 0, moved!);
  return { ...layout, order };
}

/**
 * Resizes one column to `width` pixels, clamped to
 * `MIN_COLUMN_WIDTH`–`MAX_COLUMN_WIDTH`. A non-finite width or an id the
 * layout does not list leaves it unchanged.
 *
 * @example
 * setColumnWidth(EMPTY_COLUMN_LAYOUT, "amount", 180).widths // { amount: 180 }
 */
export function setColumnWidth(
  layout: ColumnLayout,
  id: string,
  width: number,
): ColumnLayout {
  if (!layout.order.includes(id) || !Number.isFinite(width)) return layout;
  return { ...layout, widths: { ...layout.widths, [id]: clampWidth(width) } };
}

/**
 * Drops one column's stored width, so it returns to the table's own sizing.
 *
 * @example
 * clearColumnWidth(layout, "amount").widths // { }
 */
export function clearColumnWidth(
  layout: ColumnLayout,
  id: string,
): ColumnLayout {
  if (layout.widths[id] === undefined) return layout;
  const widths = { ...layout.widths };
  delete widths[id];
  return { ...layout, widths };
}

/**
 * Freezes every column a drag measured into one layout, so the first resize
 * moves only the dragged edge instead of letting auto layout reflow its
 * neighbours. Unknown ids and non-finite measurements are dropped; every
 * kept width is clamped like a dragged one.
 *
 * @example
 * seedColumnWidths(layout, { region: 90, orders: 120 })
 */
export function seedColumnWidths(
  layout: ColumnLayout,
  measured: Readonly<Record<string, number>>,
): ColumnLayout {
  const widths: Record<string, number> = {};
  for (const id of layout.order) {
    const width = measured[id];
    if (width !== undefined && Number.isFinite(width)) {
      widths[id] = clampWidth(width);
    }
  }
  return { ...layout, widths };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function widths(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
      .map(([id, width]) => [id, clampWidth(width)]),
  );
}

/**
 * Reads a stored layout without trusting it: absent, corrupt or foreign text
 * yields the default, wrong-typed entries are dropped, widths are clamped,
 * and order/hidden are deduplicated. Never throws.
 *
 * @example
 * parseColumnLayout('{"order":["b"]}') // { order: ["b"], hidden: [], widths: {} }
 */
export function parseColumnLayout(raw: string | null): ColumnLayout {
  if (raw === null) return EMPTY_COLUMN_LAYOUT;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY_COLUMN_LAYOUT;
  }
  if (!isRecord(value)) return EMPTY_COLUMN_LAYOUT;
  return {
    order: unique(strings(value.order)),
    hidden: unique(strings(value.hidden)),
    widths: widths(value.widths),
  };
}

/**
 * The inverse of `parseColumnLayout`, with width keys sorted so the same
 * layout always writes the same text (and tests can read it).
 *
 * @example
 * serializeColumnLayout(EMPTY_COLUMN_LAYOUT)
 * // '{"hidden":[],"order":[],"widths":{}}'
 */
export function serializeColumnLayout(layout: ColumnLayout): string {
  const widths = Object.fromEntries(
    Object.entries(layout.widths).sort(([a], [b]) => UNORDERED(a, b)),
  );
  return JSON.stringify({
    hidden: layout.hidden,
    order: layout.order,
    widths,
  });
}
