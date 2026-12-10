import type { Row } from "../../data/types";
import { coerceNumeric } from "../value/format";
import { assertColumns } from "./to-series";
import type {
  CategoryShare,
  CategorySharesModel,
  CategorySharesSpec,
} from "./types";

/**
 * Projects result rows into the category → measure shares a pie or funnel
 * draws — the client-side counterpart of evidence's `build-pie-chart-sql`
 * aggregation, which our fence already spells in SQL. `category`/`value`
 * name result columns (a miss throws `ColumnError` naming it and listing
 * the available ones). Order is the query's: a funnel's stage sequence is
 * its rows' order, so nothing is sorted or merged here. A row without a
 * category cell, or whose measure is not a finite non-negative number, is
 * dropped — a share of a whole cannot be negative, and ECharts would draw a
 * negative slice's label beside no shape at all.
 *
 * @example
 * toCategoryShares(rows, { category: "channel", value: "orders" })
 * // { shares: [{ name: "Direct", category: "Direct", value: 163 }, …],
 * //   total: 355, categoryValues: Map { "Direct" => "Direct", … } }
 */
export function toCategoryShares(
  rows: readonly Row[],
  spec: CategorySharesSpec,
): CategorySharesModel {
  if (rows.length === 0) {
    return { shares: [], total: 0, categoryValues: new Map() };
  }
  assertColumns(rows[0] ?? {}, spec.category, [spec.value]);
  const shares: CategoryShare[] = [];
  const categoryValues = new Map<string, unknown>();
  let total = 0;
  for (const row of rows) {
    const share = toShare(row, spec);
    if (share === undefined) continue;
    shares.push(share);
    categoryValues.set(share.name, share.category);
    total += share.value;
  }
  return { shares, total, categoryValues };
}

/**
 * The drop rule every whole-part and flow projection shares: each named cell
 * must be present, and the measure must coerce to a finite non-negative
 * number — a share of a whole, a rectangle's area and a flow all lose their
 * meaning when negative, and ECharts draws a negative datum's label beside no
 * shape. Returns the coerced measure, or `undefined` when the row cannot be
 * drawn. A pie passes its one category, a grouped treemap its category and
 * group, a sankey its source and target.
 *
 * @example
 * retainMeasure(["Direct", "Visit"], "12") // 12
 * retainMeasure([null, "Visit"], 4) // undefined
 */
export function retainMeasure(
  cells: readonly unknown[],
  measure: unknown,
): number | undefined {
  const missingCell = cells.some((cell) => cell === null || cell === undefined);
  if (missingCell) return undefined;
  const coerced = coerceNumeric(measure);
  if (coerced === null) return undefined;
  const value = Number(coerced);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return value;
}

/** One share, or `undefined` when the row can't stand on a chart. */
function toShare(
  row: Row,
  spec: CategorySharesSpec,
): CategoryShare | undefined {
  const category = row[spec.category];
  const value = retainMeasure([category], row[spec.value]);
  if (value === undefined) return undefined;
  return { name: String(category), category, value };
}
