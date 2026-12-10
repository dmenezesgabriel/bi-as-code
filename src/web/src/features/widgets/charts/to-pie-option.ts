import {
  chartChromeOption,
  describeChart,
  type TooltipParam,
} from "./to-option";
import {
  assertShareFormats,
  sharePercent,
  shareSeriesData,
  shareTooltipHtml,
} from "./share-option";
import type {
  CategoryShare,
  CategorySharesModel,
  ChartOption,
  ChartTokens,
  PieChartProps,
} from "./types";

/** The whole ring when the legend carries the names. */
const PIE_OUTER_RADIUS = 70;
/** The longest name the labelled ring clears before it starts shrinking. */
const LABEL_FIT_THRESHOLD = 8;
/** Percentage points the outer radius gives up per character over the fit. */
const LABEL_SHRINK_PER_CHARACTER = 1.5;
/** The floor that keeps a heavily labelled pie readable. */
const PIE_OUTER_RADIUS_FLOOR = 45;

/**
 * Assembles the `setOption` payload for a pie/donut model: one `pie`
 * series whose radius starts at `innerRadius` (px; `0` is a full pie) and
 * ends at 70% of the box — shrinking with the longest name when the labels
 * sit outside — a legend carrying the slice names (on by default, so
 * toggling a category is discoverable), an item tooltip reading value and
 * share of the whole, and the aria description. `props` feeds formats,
 * colours and legend gating; the model already carries the resolved shares.
 *
 * @example
 * toPieOption(toCategoryShares(rows, { category: "channel", value: "orders" }), props, tokens)
 */
export function toPieOption(
  model: CategorySharesModel,
  props: PieChartProps,
  tokens: ChartTokens,
): ChartOption {
  assertShareFormats(model, props.valueFmt);
  const legend = props.legend ?? true;
  return {
    series: [seriesOption(model, props, tokens, legend)],
    // No single palette: a slice takes its `seriesColors` entry or the
    // theme's next colour, so a whole-chart repaint would erase the split.
    ...chartChromeOption(undefined, legend),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) =>
        shareTooltipHtml(param, {
          label: props.value,
          valueFmt: props.valueFmt,
          percent: sharePercent(numericValue(param.value), model.total),
        }),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("pie", props) },
    },
    animation: false,
  };
}

/**
 * The `pie` series: `radius` draws the hole and the ring, `center` keeps
 * the plot clear of the legend row, and the data's names are the legend's.
 * With a legend the labels move off the ring so the names are toggled in
 * one place; without one they sit outside, in the mode's muted text, with a
 * leader line.
 */
function seriesOption(
  model: CategorySharesModel,
  props: PieChartProps,
  tokens: ChartTokens,
  legend: boolean,
): Record<string, unknown> {
  return {
    name: props.category,
    type: "pie",
    radius: [
      Math.max(0, props.innerRadius ?? 0),
      `${outerRadius(legend, model.shares)}%`,
    ],
    // The legend claims the top row, so a labelled plot shifts down to
    // clear it.
    center: ["50%", legend ? "56%" : "50%"],
    avoidLabelOverlap: true,
    label: legend
      ? { show: false }
      : {
          show: true,
          position: "outside",
          formatter: "{b}",
          color: tokens.mutedForeground,
        },
    labelLine: { show: !legend, length: 10, length2: 10 },
    labelLayout: { hideOverlap: true },
    data: shareSeriesData(model, props.seriesColors),
  };
}

/**
 * The outer radius for the labelled ring: 70% of the box, 1.5 points per
 * character past eight, floored at 45% so a long name cannot leave a
 * hairline pie. A legend hands the names to its own row, so the ring keeps
 * the full 70%.
 */
function outerRadius(
  legend: boolean,
  shares: readonly CategoryShare[],
): number {
  if (legend) return PIE_OUTER_RADIUS;
  const longest = shares.reduce(
    (max, share) => Math.max(max, share.name.length),
    0,
  );
  const shrunk =
    PIE_OUTER_RADIUS -
    Math.max(0, longest - LABEL_FIT_THRESHOLD) * LABEL_SHRINK_PER_CHARACTER;
  return Math.max(PIE_OUTER_RADIUS_FLOOR, Math.min(PIE_OUTER_RADIUS, shrunk));
}

/** A slice's raw measure off the tooltip params. */
function numericValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
