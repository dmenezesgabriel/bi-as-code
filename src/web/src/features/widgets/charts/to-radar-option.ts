import { unformattedText } from "../value/format";
import { nameColours, paintedDatum } from "./name-colours";
import { axisNameFont, wrapAxisName } from "./radial-labels";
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
  RadialModel,
  RadialSeries,
  RadarChartProps,
} from "./types";

/**
 * The grid's radius and centre: the largest radius whose wrapped names
 * still end inside a phone-width card, measured on a 293 px host — the
 * widest side name, "Purchased", ends at 291 px. 53% would end at 294 in
 * the browser tier, so 52% is the ceiling that holds in both font states.
 * Nudged 2% down so the top name clears the legend row above it.
 */
const RADAR_RADIUS = "52%";
const RADAR_CENTER = ["50%", "52%"] as const;
/** Grid point to axis name: tight, so a wrapped name still fits the card. */
const AXIS_NAME_GAP = 8;
/** Enough area opacity to tell two polygons apart without hiding the grid. */
const AREA_OPACITY = 0.2;
/** The vertex marker, small enough that many indicators do not read as dots. */
const SYMBOL_SIZE = 4;

/**
 * Assembles the `setOption` payload for a radar: one indicator per category
 * sharing a single maximum (so every polygon is read on one scale), one
 * `radar` polygon per series, an item tooltip listing the hovered series'
 * measure at every indicator, and the aria description. `props` feeds the
 * formats, the grid shape, the polygon fill and legend gating; the model
 * already carries the normalized cells. `domain` is the same projection over
 * the fence's unfiltered rows — the names the palette is keyed by, so a
 * `filters`-narrowed chart never repaints the names it still draws.
 *
 * @example
 * toRadarOption(toRadial(rows, { category: "stage", value: "orders" }), props, tokens)
 */
export function toRadarOption(
  model: RadialModel,
  props: RadarChartProps,
  tokens: ChartTokens,
  domain?: RadialModel,
): ChartOption {
  assertFormats(model, props.valueFmt);
  return {
    radar: gridOption(model, props),
    series: [seriesOption(model, props, tokens, domain)],
    ...chartChromeOption(undefined, legendOn(props)),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) =>
        tooltipHtml(param, model, props.valueFmt),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("radar", props) },
    },
    animation: false,
  };
}

/**
 * Validates `valueFmt` against a representative cell — a bad code throws
 * `FormatError` at option-build time, where the widget's state switch renders
 * it as the chart's error face, instead of firing inside an echarts render
 * callback. An empty model probes `0`, so a typo still lands on the error
 * face before the first row arrives.
 */
function assertFormats(model: RadialModel, valueFmt: string | undefined): void {
  probeFormat(valueFmt, model.series[0]?.values[0] ?? 0);
}

/**
 * The grid a radar legend defaults to: an unbound chart has one shape and
 * nothing to toggle, so its legend follows the `series` binding.
 */
function legendOn(props: RadarChartProps): boolean {
  return props.legend ?? props.series !== undefined;
}

/**
 * The radar grid: one indicator per category, every one reading the same
 * maximum so a polygon's distance means the same thing on every axis. Axis
 * names are the categories as text (a numeric category must not reach
 * ECharts as a number), wrapped onto a second line at the 20-character
 * limit, with the font stepped down when the grid crowds.
 */
function gridOption(
  model: RadialModel,
  props: RadarChartProps,
): Record<string, unknown> {
  const max = indicatorMax(model, props.max);
  return {
    indicator: model.categories.map((category) => ({
      name: unformattedText(category),
      max,
    })),
    shape: props.shape ?? "polygon",
    center: [...RADAR_CENTER],
    radius: RADAR_RADIUS,
    axisNameGap: AXIS_NAME_GAP,
    axisName: {
      fontSize: axisNameFont(model.categories.length),
      formatter: (name?: string) => wrapAxisName(name),
    },
  };
}

/**
 * The one maximum every indicator reads: the author's `max` when set, else
 * the largest cell rounded up to a clean step so the ring labels land on
 * round numbers. An all-zero grid reads `1`; a max of `0` divides the rings
 * into nothing.
 *
 * @example
 * indicatorMax({ categories: ["a"], series: [{ name: "s", values: [1234] }] }) // 1300
 */
function indicatorMax(
  model: RadialModel,
  override: number | undefined,
): number {
  if (override !== undefined) return override;
  const largest = Math.max(
    0,
    ...model.series.flatMap((series) => series.values),
  );
  if (largest <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(largest)) / 10;
  // A step is rarely exact in binary floating point (0.1 × 50 arrives as
  // 0.5000000000000001); twelve significant digits keep the ring label round.
  return Number((Math.ceil(largest / step) * step).toPrecision(12));
}

/**
 * The `radar` series: one datum per series name, its values index-aligned
 * with the indicators, painted the colour its name owns on both the outline
 * and the fill, filled unless the author asked for outlines. Labels are off
 * by default — at many indicators they overlap the grid lines. The colour
 * list unions the domain's names with the drawn ones, so a name missing from
 * the domain (a projection failure there) still paints instead of throwing.
 */
function seriesOption(
  model: RadialModel,
  props: RadarChartProps,
  tokens: ChartTokens,
  domain: RadialModel | undefined,
): Record<string, unknown> {
  const colours = nameColours(
    [...(domain?.series ?? []), ...model.series].map((series) => series.name),
    props.seriesColors,
    tokens,
  );
  return {
    type: "radar",
    symbolSize: SYMBOL_SIZE,
    ...(props.showValues
      ? {
          label: {
            show: true,
            formatter: (param: { readonly value?: unknown }) =>
              safeFormat(drawnValue(param.value), props.valueFmt),
          },
          labelLayout: { hideOverlap: true },
        }
      : {}),
    data: model.series.map((series) =>
      radarDatum(series, colours, props.fill ?? true),
    ),
  };
}

/**
 * One polygon: the series' values in indicator order, its name as the legend
 * key, and the colour that name owns. `painting` keys by name, never by
 * position, so filtering rows out never repaints the names that remain.
 */
function radarDatum(
  series: RadialSeries,
  colours: ReadonlyMap<string, string>,
  fill: boolean,
): Record<string, unknown> {
  const painted = paintedDatum(series.name, colours);
  const color = painted.itemStyle.color;
  return {
    ...painted,
    value: [...series.values],
    lineStyle: { color },
    ...(fill ? { areaStyle: { opacity: AREA_OPACITY } } : {}),
  };
}

/**
 * The item tooltip: the hovered series' name, then one row per indicator
 * with its `valueFmt`-formatted measure. Categories are read off the model
 * (untruncated — the grid elides, a tooltip has room) and every interpolated
 * value is escaped, because names and cells are data.
 */
function tooltipHtml(
  param: TooltipParam,
  model: RadialModel,
  valueFmt: string | undefined,
): string {
  const values = Array.isArray(param.value) ? param.value : [];
  const rows = model.categories.map(
    (category, position) =>
      `${escapeHtml(unformattedText(category))}: ${escapeHtml(safeFormat(values[position] ?? 0, valueFmt))}`,
  );
  return [escapeHtml(param.name), ...rows].join("<br/>");
}
