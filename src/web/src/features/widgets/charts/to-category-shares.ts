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

/** One share, or `undefined` when the row can't stand on a chart. */
function toShare(
  row: Row,
  spec: CategorySharesSpec,
): CategoryShare | undefined {
  const category = row[spec.category];
  if (category === null || category === undefined) return undefined;
  const coerced = coerceNumeric(row[spec.value]);
  if (coerced === null) return undefined;
  const value = Number(coerced);
  if (!Number.isFinite(value) || value < 0) return undefined;
  return { name: String(category), category, value };
}
