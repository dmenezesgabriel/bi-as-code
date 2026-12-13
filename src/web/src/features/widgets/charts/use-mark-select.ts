import { useCallback, useRef } from "react";
import type { EChartsType } from "echarts/core";
import type { QueryClient } from "../../crossfilter/types";
import {
  nextPointValues,
  pointSelectClause,
  type MarkDim,
} from "./mark-selection";
import type { ChartClickHandler, ChartClickParams } from "./types";
import { useChartPublish } from "./use-chart-publish";

/**
 * One chart's series data, dimmed under the held marks — a merge-setOption
 * over the live chart, not the prop path's `notMerge`, so the restyle lands
 * in place instead of rebuilding the chart (which would replay entry
 * animation and drop a held brush extent). Reads the applied option's own
 * series so it works at click time and on the post-repaint restore alike.
 */
function dimInPlace(
  instance: EChartsType,
  dim: MarkDim,
  held: readonly unknown[],
): void {
  const option = instance.getOption() as {
    readonly series?: readonly { readonly data?: readonly unknown[] }[];
  };
  if (!option.series?.length) return;
  instance.setOption({
    series: option.series.map((series) => ({
      data: dim(series.data ?? [], held),
    })),
  });
}

/**
 * A `select="crossfilter"` mark gesture, the shared state machine behind the
 * point charts' and the map's click interactors: a mark click publishes
 * `clausePoint(field, datum)` into `field`'s selection, shift/meta
 * accumulates into `clauseList`, and clicking the lone held mark clears.
 * The de-emphasis is painted on publish and re-painted by `optionApplied`
 * after any `notMerge` rebuild — the same restore seam the brush rides — so
 * a foreign clause's re-query keeps the reader's marks dimmed. `click` is
 * `undefined` when the chart doesn't wire a selection and `optionApplied` is
 * always safe (a no-op while nothing is held).
 *
 * `datum` reads the value a click predicates and `dim` restyles the marks
 * the selection leaves out — the only two things that differ between a
 * tuple-shaped series and a name-shaped map region.
 */
export function useMarkSelect(
  field: string | undefined,
  datum: (params: ChartClickParams) => unknown,
  dim: MarkDim,
  client: QueryClient,
): {
  click: ChartClickHandler | undefined;
  optionApplied: (instance: EChartsType) => void;
} {
  const heldRef = useRef<readonly unknown[]>([]);
  const instanceRef = useRef<EChartsType | undefined>(undefined);
  const reset = useCallback(() => {
    heldRef.current = [];
    const instance = instanceRef.current;
    if (instance) dimInPlace(instance, dim, []);
  }, [dim]);
  const { clauseOptions, publish } = useChartPublish(client, reset);
  const click = useCallback(
    (params: ChartClickParams) => {
      if (field === undefined || params.componentType !== "series") return;
      const value = datum(params);
      if (value === null || value === undefined) return;
      const event = params.event?.event;
      const additive = Boolean(event?.shiftKey || event?.metaKey);
      const next = nextPointValues(heldRef.current, value, additive);
      heldRef.current = next;
      publish(pointSelectClause(field, next, clauseOptions));
      const instance = instanceRef.current;
      if (instance) dimInPlace(instance, dim, next);
    },
    [field, datum, dim, clauseOptions, publish],
  );
  const optionApplied = useCallback(
    (instance: EChartsType) => {
      instanceRef.current = instance;
      const held = heldRef.current;
      if (held.length > 0) dimInPlace(instance, dim, held);
    },
    [dim],
  );
  return { click: field === undefined ? undefined : click, optionApplied };
}
