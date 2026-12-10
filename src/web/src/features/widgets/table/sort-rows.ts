import type { Row } from "../../data/types";
import type { Sort } from "./types";

/**
 * Sorts a copy of `rows` by one column — the input array is a shared
 * `QueryResult.rows`, so it must not be mutated. Values compare per pair:
 * number/bigint numerically (relational operators, since `-` throws on a
 * number/bigint mix), `Date` temporally, everything else as strings; null
 * and undefined always sort last regardless of direction.
 *
 * Sorting is deliberately client-side over the materialized result —
 * pushing `ORDER BY`/`LIMIT` into a re-query is the cross-filter
 * coordinator's job once it exists.
 *
 * @example
 * sortRows([{ n: 2 }, { n: 1 }], { column: "n", direction: "asc" });
 * // [{ n: 1 }, { n: 2 }]
 */
export function sortRows(rows: readonly Row[], sort: Sort): Row[] {
  return [...rows].sort((a, b) =>
    compareValues(a[sort.column], b[sort.column], sort.direction),
  );
}

/**
 * Advances the 3-state header cycle — none → desc → asc → none — for
 * `column`. Clicking a different column restarts the cycle at desc.
 *
 * @example
 * nextSort(null, "orders"); // { column: "orders", direction: "desc" }
 */
export function nextSort(current: Sort | null, column: string): Sort | null {
  if (current === null || current.column !== column) {
    return { column, direction: "desc" };
  }
  if (current.direction === "desc") {
    return { column, direction: "asc" };
  }
  return null;
}

function compareValues(
  a: unknown,
  b: unknown,
  direction: Sort["direction"],
): number {
  // Nulls sort last in both directions, so this branch must stay outside
  // the direction multiply below.
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  const result = compareCellValues(a, b);
  return direction === "asc" ? result : -result;
}

/**
 * A total preorder over the cell types a result can hold, with no direction:
 * numbers and bigints compare numerically (`-` throws on a mix, so relational
 * operators), dates temporally, strings and everything else as text — but
 * never across types: each value first ranks by type, so `10` and `"9"`
 * cannot be compared as text. `NaN` and an invalid `Date` are unordered and
 * sort after every ordered value of their rank, which keeps the comparator
 * antisymmetric and transitive where `NaN` returning 0 for every pair did not.
 *
 * @example
 * compareCellValues(2, 10); // -1
 */
export function compareCellValues(a: unknown, b: unknown): number {
  const rankA = TYPE_RANK(a);
  const rankB = TYPE_RANK(b);
  if (rankA !== rankB) return rankA - rankB;
  if (typeof a === "number" || typeof a === "bigint") {
    return compareNumbers(a, b as number | bigint);
  }
  if (a instanceof Date && b instanceof Date) {
    return compareTimes(a.getTime(), b.getTime());
  }
  return String(a).localeCompare(String(b));
}

const TYPE_RANK = (value: unknown): number => {
  if (typeof value === "number" || typeof value === "bigint") return 0;
  if (value instanceof Date) return 1;
  if (typeof value === "string") return 2;
  return 3;
};

/** Numeric order with `NaN` after every number, `NaN` equal to itself. */
function compareNumbers(a: number | bigint, b: number | bigint): number {
  const unordered = compareUnordered(isNumberNaN(a), isNumberNaN(b));
  if (unordered !== undefined) return unordered;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Chronological order with an invalid date after every valid one. */
function compareTimes(a: number, b: number): number {
  const unordered = compareUnordered(Number.isNaN(a), Number.isNaN(b));
  return unordered ?? a - b;
}

/** A number is unordered when it is `NaN`; a bigint never is. */
const isNumberNaN = (value: number | bigint): boolean =>
  typeof value === "number" && Number.isNaN(value);

/**
 * Two unordered values tie; one unordered value sorts after an ordered one.
 * Both ordered answers `undefined`, so the caller applies its own order.
 */
function compareUnordered(
  aUnordered: boolean,
  bUnordered: boolean,
): number | undefined {
  if (!aUnordered && !bUnordered) return undefined;
  if (aUnordered === bUnordered) return 0;
  return aUnordered ? 1 : -1;
}
