import type { QueryResult } from "../pages/types";
import type { QueryShape } from "../crossfilter/types";
import type { FilterIds } from "./filter-ids";
import { useFilteredQueryClient } from "./use-filtered-query-rows";
import { useSettledResult } from "./settled-result";

/** What a row count reads: `count` is unset until a result lands. */
export interface RowCount {
  readonly result: QueryResult | undefined;
  readonly count: number | undefined;
  readonly pending: boolean;
}

/**
 * The filtered re-query for a row count — one `count(*)` row back, never
 * the matching rows themselves. Predicates bind `?` args (ADR-0005).
 *
 * @example
 * useFilteredQueryClient("orders", ["q"], undefined, countShape);
 */
export const countShape: QueryShape = (block, predicate) => ({
  sql: `select count(*) as match_count from (${block.sql}) where ${predicate.sql}`,
  params: [...block.params, ...predicate.params],
  errors: [],
});

/**
 * How many rows of the `data` fence the `filters` ids leave: the fence under
 * every id's clause, and with nothing narrowing it, the registry's own rows
 * counted as they are. The last count stays while a newer re-query runs, so
 * a reader that branches on the count never blanks the branch it is showing.
 * No owner skip — a count's own clause is the point.
 *
 * @example
 * const { count } = useRowCount("order_detail", ["q"]);
 */
export function useRowCount(
  name: string,
  filters: FilterIds | undefined,
): RowCount {
  const live = useFilteredQueryClient(name, filters, undefined, countShape);
  const { result, filtered, pending } = useSettledResult(
    live.settled,
    live.filtered,
    live.pending,
  );
  if (result?.status !== "success")
    return { result, count: undefined, pending };
  const count = filtered
    ? Number(result.rows[0]?.match_count)
    : result.rows.length;
  return { result, count, pending };
}
