import { unformattedText } from "../value/format";
import { nameColours, paintedDatum } from "./name-colours";
import { axisNameFont, axisRotation, wrapAxisName } from "./radial-labels";
import { drawnValue } from "./share-option";
import {
  chartChromeOption,
  describeChart,
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type {
  ChartOption,
  ChartTokens,
  PolarChartProps,
  RadialModel,
  RadialSeries,
} from "./types";

/**
 * The ring's inner and outer radius: a small hole clears the centre, and
 * the outer edge stops at 76% of the box — at 80% the widest side label,
 * "Purchased", starts a few pixels before a 293 px host's left edge in the
 * browser tier's fallback font.
 */
const POLAR_RADIUS = ["5%", "76%"] as const;
/** The stack key every series shares, so bars stack by angle position. */
const STACK_ID = "total";

/**
 * Assembles the `setOption` payload for a polar bar chart: a category
 * `angleAxis` reading the model's categories, a hidden `radiusAxis` (the
 * ring's radius is the value, so printed ticks would repeat the bars), one
 * `bar` series per series name on `coordinateSystem: "polar"` — stacked by
 * default when `series` is bound — an item tooltip reading the hovered
 * bar's angle and formatted measure, the legend when the series column is
 * bound, and the aria description. `props` feeds the formats, the stack and
 * the colours; the model already carries the normalized cells. `domain` is
 * the same projection over the fence's unfiltered rows — the names the
 * palette is keyed by, so a `filters`-narrowed chart never repaints the
 * names it still draws.
 *
 * @example
 * toPolarOption(toRadial(rows, { category: "stage", value: "orders" }), props, tokens)
 */
export function toPolarOption(
  model: RadialModel,
  props: PolarChartProps,
  tokens: ChartTokens,
  domain?: RadialModel,
): ChartOption {
  assertFormat(model, props.valueFmt);
  return {
    polar: { radius: [...POLAR_RADIUS] },
    radiusAxis: { axisTick: { show: false }, axisLabel: { show: false } },
    angleAxis: angleAxisOption(model),
    series: seriesOptions(model, props, tokens, domain),
    ...chartChromeOption(undefined, legendOn(props)),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) =>
        tooltipHtml(param, model, props.valueFmt),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("polar", props) },
    },
    animation: false,
  };
}

/**
 * Validates `valueFmt` against a representative cell — a bad code throws
 * `FormatError` at option-build time, where the widget's state switch
 * renders it as the chart's error face, instead of firing inside an echarts
 * render callback. An empty model probes `0`, so a typo still lands on the
 * error face before the first row arrives.
 */
function assertFormat(model: RadialModel, valueFmt: string | undefined): void {
  probeFormat(valueFmt, model.series[0]?.values[0] ?? 0);
}

/**
 * The ring a polar legend defaults to: an unbound chart has one bar series
 * and nothing to toggle, so its legend follows the `series` binding.
 */
function legendOn(props: PolarChartProps): boolean {
  return props.legend ?? props.series !== undefined;
}

/**
 * The angle axis: the categories in the model's order as text (a numeric
 * category must not reach ECharts as a number), its own line and ticks
 * hidden so the bars are the only marks on the ring, and labels that wrap,
 * rotate and shrink as the categories crowd.
 */
function angleAxisOption(model: RadialModel): Record<string, unknown> {
  const count = model.categories.length;
  return {
    type: "category",
    data: model.categories.map((category) => unformattedText(category)),
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: {
      show: true,
      rotate: axisRotation(count),
      fontSize: axisNameFont(count),
      formatter: (name?: string) => wrapAxisName(name),
    },
  };
}

/**
 * One `bar` series per series name, its values index-aligned with the
 * angle categories and painted the colour its name owns. `stack` joins the
 * bars at each angle into one ring by default when `series` is bound;
 * `stack={false}` draws them side by side. The colour list unions the
 * domain's names with the drawn ones, so a name missing from the domain (a
 * projection failure there) still paints instead of throwing.
 */
function seriesOptions(
  model: RadialModel,
  props: PolarChartProps,
  tokens: ChartTokens,
  domain: RadialModel | undefined,
): readonly Record<string, unknown>[] {
  const colours = nameColours(
    [...(domain?.series ?? []), ...model.series].map((series) => series.name),
    props.seriesColors,
    tokens,
  );
  const stacked = props.stack ?? props.series !== undefined;
  return model.series.map((series) => barSeries(series, colours, stacked));
}

/**
 * One polar bar series: `painting` keys the colour by name, never by
 * position, so filtering rows out never repaints the names that remain.
 * The category gap is zero so stacked segments share one ring segment
 * instead of leaving seams between them.
 */
function barSeries(
  series: RadialSeries,
  colours: ReadonlyMap<string, string>,
  stacked: boolean,
): Record<string, unknown> {
  return {
    ...paintedDatum(series.name, colours),
    type: "bar",
    coordinateSystem: "polar",
    barCategoryGap: "0%",
    data: [...series.values],
    ...(stacked ? { stack: STACK_ID } : {}),
  };
}

/**
 * The item tooltip: the hovered bar's series name, then its angle category
 * and `valueFmt`-formatted measure. The angle is read off the model at the
 * datum's index — the same order the angle axis draws — so a renamed or
 * elided label never changes what the tooltip says. Every interpolated
 * value is escaped, because names and cells are data.
 */
function tooltipHtml(
  param: TooltipParam,
  model: RadialModel,
  valueFmt: string | undefined,
): string {
  const category = angleName(param, model);
  const value = safeFormat(drawnValue(param.value), valueFmt);
  return `${escapeHtml(param.seriesName)}<br/>${escapeHtml(category)}: ${escapeHtml(value)}`;
}

/**
 * The angle category behind a hovered bar: the model's category at the
 * datum's index, falling back to the param's own name when echarts reports
 * an index the model does not hold.
 */
function angleName(param: TooltipParam, model: RadialModel): string {
  const category =
    param.dataIndex === undefined
      ? undefined
      : model.categories[param.dataIndex];
  return unformattedText(category ?? param.name ?? "");
}
