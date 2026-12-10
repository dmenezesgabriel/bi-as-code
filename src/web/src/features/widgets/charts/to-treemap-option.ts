import {
  drawnValue,
  namedDatum,
  shareDatum,
  sharePercent,
  shareTooltipHtml,
  type NamedDatum,
  type ShareDatum,
} from "./share-option";
import {
  describeChart,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type {
  ChartOption,
  ChartTokens,
  TreemapChartProps,
  TreemapModel,
} from "./types";

/** One treemap node as echarts reads it: a rectangle, or a parent band
 * carrying its children. */
interface TreemapDatum extends NamedDatum {
  readonly value: number;
  readonly children?: readonly ShareDatum[];
}

/** The band height a parent's name draws in, above its rectangles. */
const PARENT_BAND_HEIGHT = 22;

/**
 * Assembles the `setOption` payload for a one-level treemap: a single
 * `treemap` series that never zooms (`roam`/`nodeClick`/`breadcrumb` off —
 * a report page scrolls, it does not drill), rectangles named in place with
 * their measures under `labels`, an item tooltip carrying the measure and
 * its share of the page total, and the aria description. A `group` binding
 * adds the parent band, its name in `upperLabel`.
 *
 * @example
 * toTreemapOption(toTreemap(rows, spec), props, tokens)
 */
export function toTreemapOption(
  model: TreemapModel,
  props: TreemapChartProps,
  tokens: ChartTokens,
): ChartOption {
  assertTreemapFormats(model, props.valueFmt);
  return {
    series: [seriesOption(model, props, tokens)],
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) =>
        shareTooltipHtml(param, {
          label: props.value,
          valueFmt: props.valueFmt,
          percent: sharePercent(drawnValue(param.value), model.total),
        }),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("treemap", props) },
    },
    animation: false,
  };
}

/**
 * The `treemap` series. A parent band takes its name from `upperLabel` and
 * sits above its rectangles behind a two-pixel border; a flat tree is the
 * same series without either.
 */
function seriesOption(
  model: TreemapModel,
  props: TreemapChartProps,
  tokens: ChartTokens,
): Record<string, unknown> {
  const grouped = model.kind === "grouped";
  return {
    type: "treemap",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    roam: false,
    nodeClick: false,
    breadcrumb: { show: false },
    label: {
      show: true,
      color: tokens.labelInside,
      formatter: (param: TooltipParam) => rectangleLabel(param, props),
    },
    // Only a grouped tree has a parent band to name; a flat tree keeps the
    // whole box for its rectangles.
    ...(grouped
      ? {
          upperLabel: {
            show: true,
            height: PARENT_BAND_HEIGHT,
            color: tokens.labelInside,
            formatter: (param: TooltipParam) => String(param.name ?? ""),
          },
        }
      : {}),
    itemStyle: {
      gapWidth: 2,
      borderWidth: grouped ? 2 : 0,
      borderColorSaturation: 0.5,
    },
    emphasis: { focus: "descendant" },
    data: treeData(model, props.seriesColors),
  };
}

/**
 * A rectangle's inside label: its name, then its formatted measure on a
 * second line under `labels` (a name alone is all that fits in a narrow
 * rectangle).
 */
function rectangleLabel(param: TooltipParam, props: TreemapChartProps): string {
  const name = String(param.name ?? "");
  if (props.labels !== true) return name;
  return `${name}\n${safeFormat(param.value, props.valueFmt)}`;
}

/**
 * The drawn tree: flat leaves in the query's order, or the first-appearing
 * groups each carrying its children. A parent's `value` is the exact sum of
 * its children, the size the model guarantees.
 */
function treeData(
  model: TreemapModel,
  seriesColors: TreemapChartProps["seriesColors"],
): readonly TreemapDatum[] {
  if (model.kind === "flat") {
    return model.leaves.map((leaf) => shareDatum(leaf, seriesColors));
  }
  return model.groups.map((group) => ({
    ...namedDatum(group.name, seriesColors),
    value: group.value,
    children: group.children.map((leaf) => shareDatum(leaf, seriesColors)),
  }));
}

/**
 * Probes `valueFmt` against a representative rectangle before painting: a
 * bad code throws `FormatError` at option-build time, where the widget's
 * state switch shows it, instead of inside an echarts render callback. An
 * empty tree probes `0`, so a typo still lands on the error face.
 */
function assertTreemapFormats(
  model: TreemapModel,
  valueFmt: string | undefined,
): void {
  probeFormat(valueFmt, firstMeasure(model));
}

/** The first drawn measure of whichever tree shape the model holds. */
function firstMeasure(model: TreemapModel): number {
  if (model.kind === "flat") return model.leaves[0]?.value ?? 0;
  return model.groups[0]?.children[0]?.value ?? 0;
}
