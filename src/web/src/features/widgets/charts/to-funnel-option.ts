import {
  chartChromeOption,
  describeChart,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import {
  assertShareFormats,
  shareSeriesData,
  shareTooltipHtml,
} from "./share-option";
import type {
  CategorySharesModel,
  ChartOption,
  ChartTokens,
  FunnelChartProps,
} from "./types";

/**
 * Assembles the `setOption` payload for a funnel model: one `funnel` series
 * in the query's order (`sort: "none"` — the fence's `order by` is the
 * stage sequence), each stage labelled inside with its name and formatted
 * measure, an item tooltip and the aria description. The series is sized
 * from the largest stage (`min: 0`, `max: max(values)`), squares its stages
 * off with a one-pixel gap, and starts below the legend row when the author
 * asks for one (a funnel's names live inside the stages by default).
 *
 * @example
 * toFunnelOption(toCategoryShares(rows, { category: "stage", value: "sessions" }), props, tokens)
 */
export function toFunnelOption(
  model: CategorySharesModel,
  props: FunnelChartProps,
  tokens: ChartTokens,
): ChartOption {
  assertShareFormats(model, props.valueFmt);
  const legend = props.legend ?? false;
  return {
    series: [seriesOption(model, props, tokens, legend)],
    // No single palette: a stage takes its `seriesColors` entry or the
    // theme's next colour, so a whole-chart repaint would erase the split.
    ...chartChromeOption(undefined, legend),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) =>
        shareTooltipHtml(param, {
          label: props.value,
          valueFmt: props.valueFmt,
        }),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("funnel", props) },
    },
    animation: false,
  };
}

/**
 * The `funnel` series: stages keep the query's order, sit centred at 80%
 * width, and read their names plus measures from inside labels. Labels
 * hide rather than crowd when a short host leaves no room, and the stage
 * names stay on the chart unless a legend claims them.
 */
function seriesOption(
  model: CategorySharesModel,
  props: FunnelChartProps,
  tokens: ChartTokens,
  legend: boolean,
): Record<string, unknown> {
  return {
    name: props.category,
    type: "funnel",
    sort: "none",
    left: "10%",
    width: "80%",
    top: legend ? "14%" : "2%",
    bottom: "2%",
    min: 0,
    max: scaleMax(model),
    gap: 1,
    label: {
      show: true,
      position: "inside",
      color: tokens.labelInside,
      formatter: (param: TooltipParam) =>
        `${param.name ?? ""}\n${safeFormat(param.value, props.valueFmt)}`,
    },
    labelLine: { show: false },
    labelLayout: { hideOverlap: true },
    data: shareSeriesData(model, props.seriesColors),
  };
}

/**
 * The funnel's full-width stage: the largest measure. An empty (or
 * all-zero) model keeps a non-zero scale, so echarts never divides a stage
 * by a zero span before the widget swaps in its empty face.
 */
function scaleMax(model: CategorySharesModel): number {
  const largest = model.shares.reduce(
    (max, share) => Math.max(max, share.value),
    0,
  );
  return largest > 0 ? largest : 1;
}
