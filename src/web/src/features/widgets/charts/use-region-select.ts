import { useCallback, useRef } from "react";
import type { EChartsType } from "echarts/core";
import type { QueryClient } from "../../crossfilter/types";
import type { ChartClickHandler, ChartClickParams } from "./types";
import { useChartPublish } from "./use-chart-publish";
import { nextPointValues, pointSelectClause } from "./use-point-select";

/** Mosaic `Highlight`'s de-emphasis level — unselected regions hold this opacity. */
const DIM_OPACITY = 0.2;

/** The `{name, value}` a map datum is, with no emphasis of its own. */
interface MapDatum {
  readonly name?: unknown;
  readonly value?: unknown;
}

/**
 * One region's datum with no selection emphasis: the shape the option
 * builder emits, whether or not a previous dim wrapped it.
 */
function bareDatum(item: unknown): MapDatum & { readonly itemStyle?: unknown } {
  const datum = item as MapDatum;
  return { name: datum.name, value: datum.value };
}

/**
 * One series' `data` under a held region selection — a region outside the
 * held names is wrapped at the dim opacity, a held one unwraps back to its
 * bare datum (a re-dim meets already-wrapped items, so the undo must strip
 * the emphasis rather than leave it).
 *
 * @example
 * dimRegionData([{name: "West", value: 1}], ["North"]);
 * // [{name: "West", value: 1, itemStyle: {opacity: .2}, label: {opacity: .2}}]
 */
export function dimRegionData(
  data: readonly unknown[],
  names: readonly unknown[],
): unknown[] {
  const held = new Set(names);
  return data.map((item) =>
    held.size > 0 && !held.has((item as MapDatum).name)
      ? {
          ...bareDatum(item),
          itemStyle: { opacity: DIM_OPACITY },
          label: { opacity: DIM_OPACITY },
        }
      : bareDatum(item),
  );
}

/**
 * Merge-setOption the dimmed regions over the live chart — a merge, not the
 * prop path's `notMerge`, so the restyle lands in place instead of rebuilding
 * the map (which would replay the paint and drop a roam extent).
 */
function dimRegions(instance: EChartsType, names: readonly unknown[]): void {
  const option = instance.getOption() as {
    readonly series?: readonly { readonly data?: readonly unknown[] }[];
  };
  if (!option.series?.length) return;
  instance.setOption({
    series: option.series.map((series) => ({
      data: dimRegionData(series.data ?? [], names),
    })),
  });
}

/**
 * The click interactor on a `select="crossfilter"` map: a region click
 * publishes `clausePoint(field, name)` into the region column's selection,
 * shift/meta accumulates into `clauseList`, and clicking the lone held region
 * clears — the same transition the point charts use, reading the feature's
 * name rather than a tuple's x. The de-emphasis is painted on publish and
 * re-painted by `optionApplied` after any `notMerge` rebuild, so a foreign
 * clause's re-query keeps the reader's regions dimmed.
 *
 * @example
 * const region = useRegionSelect("country", client);
 * <BoundChart regionField="country" … />
 */
export function useRegionSelect(
  field: string | undefined,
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
    if (instance) dimRegions(instance, []);
  }, []);
  const { clauseOptions, publish } = useChartPublish(client, reset);
  const click = useCallback(
    (params: ChartClickParams) => {
      if (field === undefined || params.componentType !== "series") return;
      const name = params.name;
      if (name === undefined) return;
      const event = params.event?.event;
      const additive = Boolean(event?.shiftKey || event?.metaKey);
      const next = nextPointValues(heldRef.current, name, additive);
      heldRef.current = next;
      publish(pointSelectClause(field, next, clauseOptions));
      const instance = instanceRef.current;
      if (instance) dimRegions(instance, next);
    },
    [field, clauseOptions, publish],
  );
  const optionApplied = useCallback((instance: EChartsType) => {
    instanceRef.current = instance;
    const held = heldRef.current;
    if (held.length > 0) dimRegions(instance, held);
  }, []);
  return { click: field === undefined ? undefined : click, optionApplied };
}
