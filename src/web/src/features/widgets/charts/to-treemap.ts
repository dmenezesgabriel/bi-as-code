import type { Row } from "../../data/types";
import { assertColumns } from "./to-series";
import { retainMeasure } from "./to-category-shares";
import type { CategoryShare, TreemapModel, TreemapSpec } from "./types";

/**
 * Projects result rows into the one-level tree a treemap draws — the
 * client-side counterpart of evidence's `build-treemap-sql` aggregation,
 * which our fence already spells in SQL. `category`/`value` name result
 * columns, and the optional `group` names the one parent level above them —
 * a miss throws `ColumnError` naming it and listing the available ones.
 *
 * With no `group` the model is flat: one retained row per rectangle, in the
 * query's order, exactly the shares `toCategoryShares` draws. With a `group`
 * each retained row lands in its group's node, groups keep first-appearance
 * order, a parent's value is the exact sum of its children, and a row with
 * no group cell is dropped — it has no band to sit in. A group's children
 * keep the query's order; duplicate pairs pass through, because the fence's
 * `group by` owns aggregation.
 *
 * @example
 * toTreemap(rows, { category: "stage", value: "sessions", group: "channel" })
 * // { kind: "grouped", groups: [{ name: "Direct", value: 160, children: [
 * //     { name: "Visit", category: "Visit", value: 120 }, …] }, …],
 * //   total: 290 }
 */
export function toTreemap(
  rows: readonly Row[],
  spec: TreemapSpec,
): TreemapModel {
  if (rows.length === 0) return emptyTreemap(spec);
  const group = spec.group;
  const measures = group === undefined ? [spec.value] : [spec.value, group];
  assertColumns(rows[0] ?? {}, spec.category, measures);
  if (group === undefined) return flatTreemap(rows, spec);
  return groupedTreemap(rows, spec, group);
}

/** The empty model of the shape this spec asks for. */
function emptyTreemap(spec: TreemapSpec): TreemapModel {
  if (spec.group === undefined) return { kind: "flat", leaves: [], total: 0 };
  return { kind: "grouped", groups: [], total: 0 };
}

function flatTreemap(rows: readonly Row[], spec: TreemapSpec): TreemapModel {
  const leaves: CategoryShare[] = [];
  for (const row of rows) {
    const leaf = toLeaf(row, spec);
    if (leaf !== undefined) leaves.push(leaf);
  }
  return { kind: "flat", leaves, total: sumValues(leaves) };
}

function groupedTreemap(
  rows: readonly Row[],
  spec: TreemapSpec,
  group: string,
): TreemapModel {
  const buckets = new Map<string, CategoryShare[]>();
  for (const row of rows) {
    const leaf = toLeaf(row, spec);
    if (leaf === undefined) continue;
    const name = String(row[group]);
    const children = buckets.get(name);
    if (children === undefined) buckets.set(name, [leaf]);
    else children.push(leaf);
  }
  const groups = [...buckets].map(([name, children]) => ({
    name,
    value: sumValues(children),
    children,
  }));
  return { kind: "grouped", groups, total: sumValues(groups) };
}

/**
 * One row → one rectangle. The raw category cell is kept beside its display
 * name so a later clause can predicate the real value; a grouped row also
 * requires its group cell, because an orphaned rectangle would fall outside
 * the parent bands the chart draws.
 */
function toLeaf(row: Row, spec: TreemapSpec): CategoryShare | undefined {
  const category = row[spec.category];
  const group = spec.group;
  const cells = group === undefined ? [category] : [category, row[group]];
  const value = retainMeasure(cells, row[spec.value]);
  if (value === undefined) return undefined;
  return { name: String(category), category, value };
}

/** The exact sum of the drawn values — the parent size and the page total. */
function sumValues(items: readonly { readonly value: number }[]): number {
  return items.reduce((total, item) => total + item.value, 0);
}
