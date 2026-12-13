import type { FilterIds } from "../../filters/filter-ids";
import { toFilterIds } from "../../filters/filter-ids";
import type { RowCount } from "../../filters/row-count";
import { useRowCount } from "../../filters/row-count";
import { formatValue } from "../value/format";

/** What `<Search>`'s count reads: `count` is unset until a result lands. */
type SearchMatchCount = RowCount;

/**
 * Observable Inputs' `search` result line, worded for a match.
 *
 * @example
 * formatMatchCount(140); // "140 matches"
 */
export function formatMatchCount(count: number): string {
  if (count === 0) return "No matches";
  if (count === 1) return "1 match";
  return `${formatValue(count, "num0")} matches`;
}

/**
 * How many rows of the `data` fence match the search: the fence under every
 * id in `filters` plus the search's own `id` — no owner skip, the search's
 * own clause is the point. With no clause narrowing, the registry's
 * unfiltered rows are counted as they are. The last count stays while a
 * newer re-query runs, so typing never blanks it.
 *
 * @example
 * const { count, pending } = useSearchMatchCount("order_detail", ["region"], "q");
 */
export function useSearchMatchCount(
  data: string,
  filters: FilterIds | undefined,
  id: string,
): SearchMatchCount {
  return useRowCount(data, [...toFilterIds(filters), id]);
}
