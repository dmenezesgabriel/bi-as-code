import type { Row } from "../../data/types";
import {
  domainIndex,
  emptyCategoryDomain,
  type CategoryDomain,
} from "./category-domain";
import { assertColumns, seriesKey, toY } from "./to-series";
import type { RadialModel, RadialSeries, RadialSpec } from "./types";

/** The growing matrix while rows are walked: categories plus per-name cells. */
interface RadialCells {
  readonly domain: CategoryDomain;
  readonly byName: Map<string, number[]>;
}

/**
 * Pivots result rows into the category × series matrix a radar or a polar
 * chart draws — the one model both share, because their two reference pivots
 * are the same algorithm. `category`/`value`/`series` name result columns (a
 * miss throws `ColumnError` naming it and listing the available ones). The
 * fence owns the SQL, so this never sums: one cell per (category, series)
 * pair, the last row winning, and every cell a finite non-negative number —
 * a missing, unusable or negative measure reads `0` so a polygon keeps a
 * vertex at every indicator. Categories dedupe by `String(cell)` and keep
 * first-appearance order (numeric `1` and `"1"` share one axis); a null
 * category drops its row, since a null has no axis position. With no
 * `series` bound the model carries one series named after the `value`
 * column, and a null series cell groups under `"Unknown"`.
 *
 * @example
 * toRadial(rows, { category: "stage", value: "orders", series: "channel" })
 * // { categories: ["Cart", "Checkout"],
 * //   series: [{ name: "Direct", values: [30, 20] },
 * //            { name: "Email", values: [5, 0] }] }
 */
export function toRadial(rows: readonly Row[], spec: RadialSpec): RadialModel {
  if (rows.length === 0) return { categories: [], series: [] };
  assertColumns(rows[0] ?? {}, spec.category, [spec.value], spec.series);
  const cells = collectCells(rows, spec);
  return {
    categories: cells.domain.values,
    series: [...cells.byName].map(([name, values]) =>
      materializeSeries(name, values, cells.domain.values.length),
    ),
  };
}

/** Walks the rows once, registering categories and overwriting cells. */
function collectCells(rows: readonly Row[], spec: RadialSpec): RadialCells {
  const cells: RadialCells = {
    domain: emptyCategoryDomain(),
    byName: new Map(),
  };
  for (const row of rows) {
    const category = row[spec.category];
    if (category === null || category === undefined) continue;
    const position = domainIndex(cells.domain, category);
    const values = valuesFor(cells.byName, nameOf(row, spec));
    values[position] = radialValue(row[spec.value]);
  }
  return cells;
}

/** The series a row belongs to: its cell name, or the measure when unbound. */
function nameOf(row: Row, spec: RadialSpec): string {
  if (spec.series === undefined) return spec.value;
  return seriesKey(row, spec.series);
}

/** One series' sparse value array, created empty on first appearance. */
function valuesFor(byName: Map<string, number[]>, name: string): number[] {
  const existing = byName.get(name);
  if (existing !== undefined) return existing;
  const created: number[] = [];
  byName.set(name, created);
  return created;
}

/** The read a radius takes: finite and non-negative, else `0`. */
function radialValue(cell: unknown): number {
  const value = toY(cell);
  if (value === null) return 0;
  return Math.max(0, value);
}

/** Fills a sparse array to one value per category, absent cells reading `0`. */
function materializeSeries(
  name: string,
  values: readonly number[],
  length: number,
): RadialSeries {
  return {
    name,
    values: Array.from({ length }, (_, position) => values[position] ?? 0),
  };
}
