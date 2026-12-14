import type { QueryShape } from "../../crossfilter/types";
import { identifier } from "../../data/sql-identifier";
import type { FilterIds } from "../../filters/filter-ids";
import { formatFilterValue } from "../../filters/filter-display";
import { holdsFilterValue } from "../../filters/filter-value";
import { useSettledResult } from "../../filters/settled-result";
import { useFilteredQueryClient } from "../../filters/use-filtered-query-rows";
import type { QueryResult } from "../../pages/types";

/** The token a repeat's `title` writes each iteration's value into. */
const VALUE_TOKEN = "{value}";

/** What a repeat's values read: `values` is unset until a result lands. */
export interface RepeatValues {
  readonly result: QueryResult | undefined;
  /** One entry per iteration; `[]` means no values, `undefined` means no result yet. */
  readonly values: readonly unknown[] | undefined;
  readonly pending: boolean;
}

/**
 * The filtered re-query for a repeat's iterations — one row per distinct
 * non-null `column` value of the fence, under the declared filters'
 * predicates, which bind `?` args (ADR-0005). No `order by`: the one
 * comparator both lanes share orders the values in JavaScript, so a SQL
 * collation can never disagree with it.
 *
 * @example
 * useFilteredQueryClient("region_week", ["region"], undefined, valuesShape("region"));
 */
export function valuesShape(column: string): QueryShape {
  const quoted = identifier(column);
  return (block, predicate) => ({
    sql: `select distinct ${quoted} as value from (${block.sql}) where ${quoted} is not null and (${predicate.sql})`,
    params: [...block.params, ...predicate.params],
    errors: [],
  });
}

/**
 * The one order two iterations of a repeat come in: numeric collation of the
 * display form, so `Week 9` precedes `Week 10`, then the value itself when
 * two values print the same — numeric collation calls `"1"` and `"01"`
 * equal, and a `Date` prints to the second, so without that second step a
 * row shuffle could swap two cells the display form cannot tell apart. Total
 * on the value: `0` only when both cells are the same value.
 *
 * @example
 * ["Week 10", "Week 9"].sort(compareRepeatValues); // ["Week 9", "Week 10"]
 */
export function compareRepeatValues(a: unknown, b: unknown): number {
  const displayed = compareText(String(a), String(b), { numeric: true });
  if (displayed !== 0) return displayed;
  return compareText(valueKey(a), valueKey(b));
}

/**
 * The iterations one fence's rows yield: its column's non-null values, one
 * per distinct value and ordered by `compareRepeatValues`. The registry lane
 * derives them from its own rows and the filtered lane from its `value` rows,
 * so both lanes keep the iterations `select distinct` would.
 *
 * @example
 * iterationValues(["Week 10", "Week 9", null, "Week 10"]); // ["Week 9", "Week 10"]
 */
export function iterationValues(cells: readonly unknown[]): unknown[] {
  const byValue = new Map<string, unknown>();
  for (const cell of cells) {
    if (cell == null) continue;
    const key = valueKey(cell);
    if (!byValue.has(key)) byValue.set(key, cell);
  }
  return [...byValue.values()].sort(compareRepeatValues);
}

/**
 * The iterations a filter's held value yields: one per value of a list pick,
 * one for a lone pick, and none at all in every state the inputs write when
 * cleared (`""`, `[]`, `false`, unset). The values take the same distinct
 * rule and comparator as a fence's rows, so a page's iterations read in one
 * order whichever source built them.
 *
 * @example
 * filterIterations(["Partner", "Direct"]); // ["Direct", "Partner"]
 * filterIterations([]); // []
 */
export function filterIterations(held: unknown): unknown[] {
  if (!holdsFilterValue(held)) return [];
  return iterationValues(Array.isArray(held) ? held : [held]);
}

/**
 * A repeat's `title` with each `{value}` token replaced by the iteration's
 * value in its reader-facing form. The value is written by a replacer
 * function, so a value holding `$&` or `` $` `` lands verbatim.
 *
 * @example
 * repeatTitle("Region: {value}", "West"); // "Region: West"
 */
export function repeatTitle(template: string, value: unknown): string {
  return template.replaceAll(VALUE_TOKEN, () => formatFilterValue(value));
}

/**
 * A repeat iteration's React key: the value's identity, so two sections whose
 * labels print the same (`"1"` and `"01"`, two instants inside one second)
 * stay two sections, and narrowing the page filter keeps the section whose
 * value survived rather than remounting whatever moved into its position.
 *
 * @example
 * <RepeatedSection key={iterationKey(value)} … />;
 */
export function iterationKey(value: unknown): string {
  return valueKey(value);
}

/**
 * The iterations a `<Repeat>` renders: the distinct `column` values of the
 * `name` fence, narrowed by the `filters` ids. With nothing narrowing the
 * fence, the registry's own rows supply the values and no second query runs;
 * otherwise `valuesShape` re-queries for them. The last values stay while a
 * newer read runs, so a filter change never blanks the sections a reader is
 * in. `values` is `undefined` while no result has landed or the query
 * failed; a fence with no values yields `[]`.
 *
 * @example
 * const { values } = useRepeatValues("region_week", "region", ["region"]);
 */
export function useRepeatValues(
  name: string,
  column: string,
  filters: FilterIds | undefined,
): RepeatValues {
  const live = useFilteredQueryClient(
    name,
    filters,
    undefined,
    valuesShape(column),
  );
  const { result, filtered, pending } = useSettledResult(
    live.settled,
    live.filtered,
    live.pending,
  );
  if (result?.status !== "success")
    return { result, values: undefined, pending };
  const cells = result.rows.map((row) => (filtered ? row.value : row[column]));
  return { result, values: iterationValues(cells), pending };
}

/** Collation of the display form, then code-unit order — the tie-break a total order needs. */
function compareText(
  a: string,
  b: string,
  options?: Intl.CollatorOptions,
): number {
  const collated = a.localeCompare(b, undefined, options);
  if (collated !== 0) return collated;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * A cell's identity as an iteration: a `Date` by its instant, since the
 * display form stops at the second, and every other value by its type and
 * text — the same equality `select distinct` applies to a typed column.
 */
function valueKey(cell: unknown): string {
  if (cell instanceof Date) return `date:${cell.getTime()}`;
  if (typeof cell === "bigint") return `bigint:${cell.toString()}`;
  return `${typeof cell}:${String(cell)}`;
}
