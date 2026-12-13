import type { EChartsType } from "echarts/core";
import type { QueryClient } from "../../crossfilter/types";
import { DIM_OPACITY, sameX } from "./mark-selection";
import type { ChartClickHandler, ChartClickParams } from "./types";
import { useMarkSelect } from "./use-mark-select";

/** The clicked mark's x: our series and scatter data bind `[x, y, …]` tuples. */
function datumX(params: ChartClickParams): unknown {
  return Array.isArray(params.value) ? params.value[0] : params.value;
}

/**
 * The `[x, …]` tuple behind a series data item — the option emits bare
 * tuples, a re-dim meets `{value}`-wrapped ones. Non-tuple items (a
 * histogram's bare counts) return undefined and never dim.
 */
function itemTuple(item: unknown): readonly unknown[] | undefined {
  const value = Array.isArray(item)
    ? item
    : (item as { readonly value?: unknown } | null | undefined)?.value;
  return Array.isArray(value) ? value : undefined;
}

/**
 * One series' `data` under a held point selection — marks whose x isn't in
 * `values` wrap as `{value, itemStyle, label}` at the dim opacity (mosaic
 * `Highlight`'s per-mark attribute write, ours computed locally off the
 * clause the chart just published); an empty selection unwraps back to
 * bare tuples.
 *
 * @example
 * dimSeriesData([["West", 1], ["North", 2]], ["West"]);
 * // [["West", 1], {value: ["North", 2], itemStyle: {opacity: .2}, …}]
 */
export function dimSeriesData(
  data: readonly unknown[],
  values: readonly unknown[],
): unknown[] {
  return data.map((item) => {
    const tuple = itemTuple(item);
    if (tuple === undefined) return item;
    if (values.length > 0 && !values.some((v) => sameX(v, tuple[0]))) {
      return {
        value: [...tuple],
        itemStyle: { opacity: DIM_OPACITY },
        label: { opacity: DIM_OPACITY },
      };
    }
    return [...tuple];
  });
}

/**
 * The click interactor on a `select="crossfilter"` chart (mosaic's `Toggle`
 * port): the chart's marks are `[x, y]` tuples, so a click predicates the
 * tuple's x. The shared state machine — publish, accumulate, clear, dim and
 * restore — lives in `use-mark-select.ts`.
 *
 * @example
 * const point = usePointSelect("region", client);
 * <BoundChart pointField="region" … />
 */
export function usePointSelect(
  field: string | undefined,
  client: QueryClient,
): {
  click: ChartClickHandler | undefined;
  optionApplied: (instance: EChartsType) => void;
} {
  return useMarkSelect(field, datumX, dimSeriesData, client);
}
