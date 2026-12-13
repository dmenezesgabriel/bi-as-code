import type { EChartsType } from "echarts/core";
import type { QueryClient } from "../../crossfilter/types";
import { DIM_OPACITY } from "./mark-selection";
import type { ChartClickHandler, ChartClickParams } from "./types";
import { useMarkSelect } from "./use-mark-select";

/** The `{name, value}` a map datum is, with no emphasis of its own. */
interface MapDatum {
  readonly name?: unknown;
  readonly value?: unknown;
}

/**
 * One region's datum with no selection emphasis: the shape the option
 * builder emits, whether or not a previous dim wrapped it.
 */
function bareDatum(item: unknown): MapDatum {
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

/** The region a map click predicates: echarts names the datum by its feature. */
function regionName(params: ChartClickParams): unknown {
  return params.name;
}

/**
 * The click interactor on a `select="crossfilter"` map: a region click
 * predicates the feature's name — a map datum is `{name, value}`, not an
 * `[x, y]` tuple — and everything else (publish, accumulate, clear, dim,
 * restore) is the shared mark-selection machine in `use-mark-select.ts`.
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
  return useMarkSelect(field, regionName, dimRegionData, client);
}
