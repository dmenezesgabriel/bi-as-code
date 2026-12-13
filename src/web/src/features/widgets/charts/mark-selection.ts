import { clauseList, clausePoint } from "../../crossfilter/clause";
import type { ClauseOptions, SelectionClause } from "../../crossfilter/types";

/** Mosaic `Highlight`'s de-emphasis level — unselected marks hold this opacity. */
export const DIM_OPACITY = 0.2;

/**
 * How a chart's series data is restyled under a held selection: the marks the
 * reader did not pick keep their datum and take the dim opacity, and a
 * re-dim meets items that are already wrapped, so the undo strips the
 * emphasis instead of stacking it. A chart supplies its own shape — a series
 * point is an `[x, y]` tuple, a map region a `{name, value}` datum.
 */
export type MarkDim = (
  data: readonly unknown[],
  held: readonly unknown[],
) => unknown[];

/**
 * Held-mark equality: `Object.is`, except `Date` which compares by instant —
 * equal cells emit fresh `Date` objects per render, so identity would never
 * see the same mark clicked twice.
 */
export function sameX(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  return Object.is(a, b);
}

/**
 * The accumulated-selection transition, the port of mosaic `Toggle.js`'s
 * pointer handler: a shift/meta click toggles the mark in or out of the held
 * list; a plain click on the lone selected mark clears; any other plain click
 * replaces.
 *
 * @example
 * nextPointValues(["West"], "North", true); // ["West", "North"]
 */
export function nextPointValues(
  selected: readonly unknown[],
  x: unknown,
  additive: boolean,
): readonly unknown[] {
  if (additive && selected.length > 0) {
    const kept = selected.filter((value) => !sameX(value, x));
    if (kept.length === selected.length) return [...selected, x];
    return kept;
  }
  if (selected.length === 1 && sameX(selected[0], x)) return [];
  return [x];
}

/**
 * The clause an accumulated selection publishes: one point is a `=` point
 * clause, several an `IN` list, none a predicate-less clause — still carrying
 * `fields` so the publish seam can route it, since clearing is its only job.
 *
 * @example
 * pointSelectClause("region", ["West"], { source, clients });
 * // { fields: ["region"], predicate: { sql: '"region" = ?', params: ["West"] }, … }
 */
export function pointSelectClause(
  field: string,
  values: readonly unknown[],
  options: ClauseOptions,
): SelectionClause {
  if (values.length === 1) return clausePoint(field, values[0], options);
  return clauseList(field, values.length === 0 ? undefined : values, options);
}
