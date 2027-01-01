import { formatValue } from "../value/format";
import type { FormatRange } from "../value/types";
import {
  referenceOverlay,
  referenceValueExtent,
  referenceXExtent,
} from "./references-option";
import { toPercentageStack } from "./stack";
import { pinnedTimeTicks } from "./time-ticks";
import { timeTickLabels } from "./date-tick-labels";
import type {
  CalendarHeatmapProps,
  CandlestickChartProps,
  ChartOption,
  ChartReferenceSpec,
  ChartSeries,
  ChartTokens,
  CategoryShareChartProps,
  ComboChartProps,
  HeatmapChartProps,
  HistogramChartProps,
  MapProps,
  SankeyChartProps,
  SeriesChartProps,
  SeriesChartType,
  SeriesModel,
  StackedMode,
  TreemapChartProps,
  RadialChartProps,
  WaterfallChartProps,
  XAxisKind,
} from "./types";
import { axisValueRange, seriesValueRange } from "./value-range";

/**
 * The echarts params one hovered point contributes to an axis tooltip: the
 * field subset we read, declared so the formatter stays typed against the
 * engine's loose callback signature.
 */
export interface TooltipParam {
  readonly seriesName?: string;
  readonly marker?: string;
  readonly value?: unknown;
  readonly data?: unknown;
  readonly axisValue?: unknown;
  readonly dataIndex?: number;
  /** The datum's category name — an item trigger's title, and the slice's label. */
  readonly name?: string;
}

/**
 * Assembles the full `setOption` payload for a series chart: typed axes,
 * stacked/normalized series, axis tooltip, legend and the aria
 * description. `props.stacked === "100%"` normalizes the model here —
 * `toSeries` always emits raw values so tooltips keep the un-normalized
 * number on the point's third slot. Ticks and point labels format against
 * one range per axis so they share a unit; the tooltip keeps each value's
 * own magnitude — a hover wants the exact number.
 *
 * `x`/`y`/`series` in `props` feed only the generated aria description —
 * the model already carries the resolved data.
 *
 * @example
 * toChartOption(toSeries(rows, { x: "week", y: "orders" }, "line"), "line", props, tokens)
 */
export function toChartOption(
  model: SeriesModel,
  type: SeriesChartType,
  props: SeriesChartProps,
  tokens: ChartTokens,
  references?: readonly ChartReferenceSpec[],
): ChartOption {
  assertFormats(model, props);
  const percentage = props.stacked === "100%";
  const series = percentage ? toPercentageStack(model.series) : model.series;
  const legend = props.legend ?? series.length > 1;
  const yRange = seriesValueRange(series, props.stacked);
  const labelsAsAxis = labelsReplaceValueAxis(type, props);
  const yAxis = yAxisOption(props, percentage, yRange);
  const labelRange =
    labelsAsAxis && yRange ? { ...yRange, standalone: true } : yRange;
  const xRange =
    model.xType === "value" ? axisValueRange(model.xDomain) : undefined;
  // A 100% stack's axis reads shares, so a reference there is a fraction
  // labelled in percent; everywhere else it reads the value axis's own unit.
  const marks = referenceOverlay(references, {
    tokens,
    xType: model.xType,
    yFmt: percentage ? "pct0" : props.yFmt,
    yRange: percentage ? undefined : yRange,
    xFmt: props.xFmt,
    xRange,
  });
  return {
    grid: gridOption(legend),
    xAxis: {
      ...xAxisOption(model, props),
      ...referenceXExtent(marks.xValues, model.xType, model.xDomain),
    },
    yAxis: {
      ...(labelsAsAxis ? withoutValueReadout(yAxis) : yAxis),
      ...referenceValueExtent(
        marks.yValues,
        percentage ? { min: 0, max: 1 } : yRange,
      ),
    },
    series: [
      ...series.map((s) => seriesOption(s, type, props, labelRange, tokens)),
      ...marks.series,
    ],
    ...chartChromeOption(
      props.color,
      legend,
      marks.series.length === 0 ? undefined : series.map((s) => s.name),
    ),
    tooltip: {
      trigger: "axis",
      formatter: (params: TooltipParam | readonly TooltipParam[]) =>
        tooltipHtml(params, props, percentage),
    },
    aria: {
      enabled: true,
      label: { description: describeChart(type, props) + marks.description },
    },
  };
}

/**
 * Validates every fmt prop against a sample of the column it will format —
 * a bad code throws `FormatError` at option-build time, where the widget's
 * state switch renders it as the chart's error face, instead of firing
 * inside an echarts render callback.
 */
function assertFormats(model: SeriesModel, props: SeriesChartProps): void {
  probeFormat(props.xFmt, xSample(model));
  probeFormat(props.yFmt, cellSample(model.series, 1));
  probeFormat(props.labelsFmt, cellSample(model.series, 1));
}

/**
 * Probes one fmt prop against a representative cell — skips the probe when
 * the prop is unset, so every fmt stays opt-in.
 */
export function probeFormat(fmt: string | undefined, sample: unknown): void {
  if (fmt !== undefined) formatValue(sample, fmt);
}

/**
 * The optional chrome every chart-family option shares: legend (gated on
 * `legend`) and a single-color palette — spread into the option literal
 * after `series`. It takes only the one prop it paints, so a chart kind
 * whose surface carries no `color` still shares the chrome. The chart
 * `title` is never painted here: `BoundChart` renders it as text above the
 * canvas.
 */
export function chartChromeOption(
  color: string | undefined,
  legend: boolean,
  names?: readonly string[],
): Record<string, unknown> {
  return {
    // `names` pins the legend to the data series: a chart with reference
    // overlays has dataless series echarts would otherwise collect as items
    // no selection can map back to a value.
    ...(legend
      ? {
          legend: {
            top: 0,
            ...(names === undefined ? {} : { data: [...names] }),
          },
        }
      : {}),
    ...(color !== undefined ? { color: [color] } : {}),
  };
}

/**
 * The first non-null value at `index` across every series' points — the
 * cell a fmt prop gets probed against (y at 1, scatter size at 2). Falls
 * back to `0` so a probe still exercises the code when every cell is null.
 */
export function cellSample(
  series: readonly { readonly data: readonly (readonly unknown[])[] }[],
  index: number,
): unknown {
  for (const s of series) {
    for (const point of s.data) {
      const value = point[index];
      if (value !== null && value !== undefined) return value;
    }
  }
  return 0;
}

export function xSample(model: {
  readonly xDomain: readonly unknown[];
  readonly xType: XAxisKind;
}): unknown {
  const first = model.xDomain.find((v) => v !== undefined && v !== null);
  if (first !== undefined) return first;
  return model.xType === "time" ? new Date(0) : 0;
}

/**
 * `formatValue` for render-callback sites: a probe already validated the
 * code, so a throw here means a mixed-type cell — degrade to the raw string
 * rather than breaking the chart mid-render. `range` is the span of the axis
 * the value sits on, so its labels share a unit.
 */
export function safeFormat(
  value: unknown,
  code?: string,
  range?: FormatRange,
): string {
  try {
    return formatValue(value, code, range);
  } catch {
    return String(value);
  }
}

/**
 * The grid starts under the legend when one is on. `rightReservePx` is the
 * room the caller keeps on the right edge — a chart with a second value axis
 * passes `SECOND_AXIS_RESERVE_PX`; the 16 px default keeps every one-axis
 * chart's plot unchanged.
 */
export function gridOption(
  legend: boolean,
  rightReservePx = 16,
): Record<string, unknown> {
  const top = legend ? 36 : 8;
  // The grid shrinks until the axis labels *and* axis names fit the rect
  // (echarts 6 `outerBounds`; 'axisLabel' alone let an end-anchored y title
  // or a `nameGap`-offset x title paint past the canvas edge).
  return {
    top,
    left: 8,
    right: rightReservePx,
    bottom: 8,
    outerBoundsMode: "same",
    outerBoundsContain: "all",
  };
}

export function xAxisOption(
  model: { readonly xDomain: readonly unknown[]; readonly xType: XAxisKind },
  props: { readonly xFmt?: string; readonly xTitle?: string },
): Record<string, unknown> {
  const xRange =
    model.xType === "value" ? axisValueRange(model.xDomain) : undefined;
  const formatter = xTickFormatter(model, props.xFmt, xRange);
  const pinned =
    model.xType === "time" ? pinnedTimeTicks(model.xDomain) : undefined;
  return {
    type: model.xType,
    ...(model.xType === "category" ? { data: [...model.xDomain] } : {}),
    boundaryGap: xBoundaryGap(model.xType, pinned),
    ...(props.xTitle !== undefined
      ? { name: props.xTitle, nameLocation: "middle", nameGap: 30 }
      : {}),
    ...xLabelOption(model.xType, formatter, pinned),
    ...wholeTickOption(xRange),
    animation: false,
  };
}

/**
 * Category bands pad by default; continuous axes pad 1%/2% so the first and
 * last tick labels aren't clipped at the plot edge. Pinned ticks sit on the
 * first and last data points, whose centred labels need the same room on
 * both sides.
 */
function xBoundaryGap(
  xType: XAxisKind,
  pinned: readonly number[] | undefined,
): unknown {
  if (xType === "category") return true;
  return pinned !== undefined ? ["2%", "2%"] : ["1%", "2%"];
}

/**
 * The x labels (and, when pinned, ticks): a time axis with few dates pins a
 * tick and label to each one, keeps both end labels and leaves overlap to
 * `fitTimeAxisLabels`, which thins by an even stride where the engine's
 * greedy `hideOverlap` would drop arbitrary labels; a dense time axis keeps
 * the engine's own ticks, whose overlaps `hideOverlap` drops evenly.
 */
function xLabelOption(
  xType: XAxisKind,
  formatter: ((value: unknown, index: number) => string) | undefined,
  pinned: readonly number[] | undefined,
): Record<string, unknown> {
  const label = formatter !== undefined ? { formatter } : {};
  if (pinned !== undefined) {
    const customValues = [...pinned];
    return {
      axisTick: { customValues },
      axisLabel: {
        ...label,
        customValues,
        showMinLabel: true,
        showMaxLabel: true,
        hideOverlap: false,
      },
    };
  }
  if (xType === "time") return { axisLabel: { ...label, hideOverlap: true } };
  return formatter !== undefined ? { axisLabel: label } : {};
}

/**
 * An axis over whole numbers ticks on whole numbers — echarts would
 * otherwise split a 0–3 axis at 0.5 and label a week or an order count that
 * cannot exist.
 */
function wholeTickOption(
  range: FormatRange | undefined,
): Record<string, unknown> {
  return range?.whole === true ? { minInterval: 1 } : {};
}

/**
 * The x-tick formatter per axis kind: a `time` axis keeps echarts' adaptive
 * labels unless `xFmt` pins one (ticks arrive as epoch ms — re-wrapped as
 * `Date` for `formatValue`); a `value` axis always gains the numeric default
 * so raw magnitudes read `4M` not `4000000`, scaled by the x domain so
 * every tick shares a unit; a `category` axis only formats when the author
 * asked (its labels are already strings).
 */
/**
 * The x tick text: a value axis formats its numbers, a time axis names the
 * month on its first tick and at every month change (a bare day everywhere
 * else) unless the author set `xFmt`, and a category axis formats through
 * `xFmt` when one is set. `undefined` leaves the engine's own labels.
 */
function xTickFormatter(
  model: { readonly xDomain: readonly unknown[]; readonly xType: XAxisKind },
  xFmt: string | undefined,
  xRange: FormatRange | undefined,
): ((value: unknown, index: number) => string) | undefined {
  if (model.xType === "value") return (v) => safeFormat(v, xFmt, xRange);
  if (model.xType === "time") {
    if (xFmt === undefined) return timeTickLabels(model.xDomain);
    return (v) => safeFormat(new Date(Number(v)), xFmt);
  }
  if (xFmt === undefined) return undefined;
  return (v) => safeFormat(v, xFmt);
}

export function yAxisOption(
  props: { readonly yTitle?: string; readonly yFmt?: string },
  percentage: boolean,
  yRange?: FormatRange,
): Record<string, unknown> {
  // On a "100%" stack the axis is fractions — pin 0–1 and format ticks as
  // percents; the author's yFmt still applies to the raw values shown in the
  // tooltip and labels.
  const sideTitle = percentage && props.yTitle !== undefined;
  return {
    type: "value",
    animation: false,
    ...(percentage ? { min: 0, max: 1 } : wholeTickOption(yRange)),
    ...(props.yTitle !== undefined
      ? {
          name: props.yTitle,
          // A 100% axis tops out with the "100%" label colliding with an
          // end-anchored title — the side (rotated) title clears it.
          nameLocation: sideTitle ? "middle" : "end",
          ...(sideTitle ? { nameRotate: 90, nameGap: 50 } : {}),
        }
      : {}),
    axisLabel: {
      formatter: (v: unknown) =>
        safeFormat(v, percentage ? "pct0" : props.yFmt, yRange),
    },
  };
}

/**
 * A non-stacked bar with `labels` prints every value on its mark, so the
 * value axis' ticks and gridlines only repeat them — NN/g: "We can simply
 * remove the y-axis and grid lines, since the data labels render them
 * redundant" (https://www.nngroup.com/articles/clutter-charts/). A stacked
 * bar's labels are segments, not the totals the axis reads, and a line's
 * labels thin out under `hideOverlap`, so both keep their axis.
 * ADR-0015 records the decision.
 */
function labelsReplaceValueAxis(
  type: SeriesChartType,
  props: SeriesChartProps,
): boolean {
  return type === "bar" && props.labels === true && !props.stacked;
}

/** The value axis with its tick labels and gridlines off — the baseline stays. */
function withoutValueReadout(
  axis: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...axis,
    axisLabel: { ...(axis.axisLabel as object), show: false },
    splitLine: { show: false },
  };
}

/**
 * The bar width cap every cartesian bar chart shares: a banded bar wider
 * than this reads as a block, not a measure.
 */
export const BAR_MAX_WIDTH_PX = 60;

/** The point size a line marker or a scatter mark draws at. */
export const MARK_SYMBOL_SIZE_PX = 9;

function seriesOption(
  series: ChartSeries,
  type: SeriesChartType,
  props: SeriesChartProps,
  labelRange: FormatRange | undefined,
  tokens: ChartTokens,
): Record<string, unknown> {
  const echartsType = type === "area" ? "line" : type;
  const lineLike = echartsType === "line";
  return {
    name: series.name,
    type: echartsType,
    // Copy points — echarts may reorder/mutate series data; the model belongs
    // to the caller.
    data: series.data.map((point) => [...point]),
    ...(props.stacked ? { stack: "total" } : {}),
    ...(type === "area" ? { areaStyle: {} } : {}),
    ...(type === "bar" ? { barMaxWidth: BAR_MAX_WIDTH_PX } : {}),
    ...(props.seriesColors?.[series.name] !== undefined
      ? { color: props.seriesColors[series.name] }
      : {}),
    ...(lineLike ? lineMarkOption(props.labels === true) : {}),
    ...(props.labels ? labelOption(type, props, labelRange, tokens) : {}),
    emphasis: {
      focus: "series",
      blurScope: "coordinateSystem",
      ...(lineLike
        ? { lineStyle: { width: 3 }, itemStyle: { opacity: 1 } }
        : {}),
    },
  };
}

/**
 * Line/area defaults: markers exist for hover/tooltip but stay invisible to
 * keep dense series readable. When `labels` is on, echarts ties point-label
 * visibility to symbol opacity — so opacity comes back to 1 and the dot is
 * hidden by a zero `symbolSize` instead.
 */
export function lineMarkOption(labeled: boolean): Record<string, unknown> {
  return {
    symbol: "circle",
    symbolSize: labeled ? 0 : MARK_SYMBOL_SIZE_PX,
    showSymbol: true,
    triggerEvent: true,
    lineStyle: { width: 1.75 },
    itemStyle: { opacity: labeled ? 1 : 0 },
  };
}

export function labelOption(
  type: SeriesChartType | "scatter",
  props: {
    readonly labelsFmt?: string;
    readonly yFmt?: string;
    readonly stacked?: StackedMode;
  },
  yRange: FormatRange | undefined,
  tokens: ChartTokens,
): Record<string, unknown> {
  const fmt =
    props.labelsFmt ?? (props.stacked === "100%" ? "pct0" : props.yFmt);
  const position = labelPosition(type, props.stacked);
  return {
    label: {
      show: true,
      position,
      ...(position === "inside" ? { color: tokens.labelInside } : {}),
      formatter: (p: { value?: unknown }) =>
        safeFormat(yOf(p.value), fmt, yRange),
    },
    labelLayout: { hideOverlap: true },
  };
}

function labelPosition(
  type: SeriesChartType | "scatter",
  stacked?: StackedMode,
): string {
  // A stacked bar's top edge belongs to the whole stack — a segment value
  // there misleads, so labels go inside the band.
  if (type === "bar") return stacked ? "inside" : "top";
  return "top";
}

/**
 * The y of a point echarts hands a formatter — `[x, y]` pairs on a value,
 * time or histogram x, the bare value on a category x.
 *
 * @example
 * yOf([20.5, 3]) // 3
 */
export function yOf(value: unknown): unknown {
  return Array.isArray(value) ? value[1] : value;
}

function tooltipHtml(
  params: TooltipParam | readonly TooltipParam[],
  props: SeriesChartProps,
  percentage: boolean,
): string {
  return axisTooltipHtml(params, props.xFmt, (param) =>
    seriesTooltipValue(param, props.yFmt, percentage),
  );
}

/** One series point's tooltip text — the value, and its share on a 100% stack. */
function seriesTooltipValue(
  param: TooltipParam,
  yFmt: string | undefined,
  percentage: boolean,
): string {
  const [, y, raw] = pointTuple(param);
  const shown = safeFormat(raw ?? y, yFmt);
  if (!percentage || typeof y !== "number") return shown;
  return `${safeFormat(y, "pct0")} (${shown})`;
}

/**
 * Assembles an axis tooltip's HTML: the hovered period as the title, then
 * one row per param, each the engine's marker, the series name and the text
 * the caller renders for that param. The one place a tooltip's escaping and
 * line breaks live, so no chart kind re-derives them.
 *
 * @example
 * axisTooltipHtml(params, props.xFmt, (p) => safeFormat(pointTuple(p)[1], "usd0"))
 */
export function axisTooltipHtml(
  params: TooltipParam | readonly TooltipParam[],
  titleFormat: string | undefined,
  valueOf: (param: TooltipParam) => string,
): string {
  const list = Array.isArray(params) ? params : [params];
  const first = list[0];
  if (first === undefined) return "";
  const title = escapeHtml(safeFormat(pointTuple(first)[0], titleFormat));
  const rows = list.map(
    (param) =>
      `${param.marker ?? ""} ${escapeHtml(param.seriesName)}: ${escapeHtml(valueOf(param))}`,
  );
  return [title, ...rows].join("<br/>");
}

/**
 * The `[x, y, rawY?]` tuple behind a tooltip param. `param.value` carries it
 * for array-typed series data; fall back to `data`, then to the axis pair.
 */
export function pointTuple(param: TooltipParam): readonly unknown[] {
  const v = param.value ?? param.data;
  if (Array.isArray(v)) return v;
  return [param.axisValue, v];
}

/** Every chart kind an option builder describes itself as. */
type ChartKind =
  | SeriesChartType
  | "scatter"
  | "histogram"
  | "heatmap"
  | "calendar"
  | "pie"
  | "funnel"
  | "treemap"
  | "sankey"
  | "radar"
  | "polar"
  | "candlestick"
  | "waterfall"
  | "combo";

/** Every column-binding shape a chart tag declares. */
type ChartBindings =
  | SeriesChartProps
  | HistogramChartProps
  | HeatmapChartProps
  | CalendarHeatmapProps
  | CategoryShareChartProps
  | TreemapChartProps
  | SankeyChartProps
  | RadialChartProps
  | CandlestickChartProps
  | WaterfallChartProps
  | ComboChartProps;

export function describeChart(type: ChartKind, props: ChartBindings): string {
  const split =
    "series" in props && props.series !== undefined
      ? `, split by ${props.series}`
      : "";
  // A share chart, a treemap and a radial chart bind category/value — the
  // measure and the category the slices, rectangles or axes name.
  if ("category" in props)
    return `${describeCategoryChart(type, props)}${split}`;
  // A sankey binds source/target/value and has no x, so it must be read
  // before the value-only histogram branch.
  if ("source" in props && "target" in props) {
    return `sankey chart of ${props.value} from ${props.source} to ${props.target}`;
  }
  // A calendar binds date/value and has no x — it must be read before the
  // heatmap and histogram branches, which both key on `value`.
  if ("date" in props)
    return `calendar heatmap of ${props.value} by ${props.date}`;
  // A heatmap binds x/y/value — its description names all three columns; a
  // histogram binds `value` alone (no x) and reads the distributed column.
  if ("value" in props && "x" in props) {
    return `heatmap chart of ${props.value} by ${props.x} and ${props.y}`;
  }
  if ("value" in props) return `histogram chart of ${props.value}${split}`;
  // A candle binds four legs and no `y` — name each leg, then the volume the
  // overlay band reads when one is bound.
  if ("open" in props) return describeCandleChart(props);
  // A combo binds its measures, not one `y` — name every measure and the
  // ones that read the second axis.
  if ("measures" in props) return describeComboChart(props);
  const ys = Array.isArray(props.y) ? props.y.join(", ") : props.y;
  return `${type} chart of ${ys} by ${props.x}${split}`;
}

/**
 * The aria description a map reads out: the measure and the column naming
 * each shape for a choropleth, or the coordinate pair a point layer places.
 * Kept apart from `describeChart` because a map binds a shape document
 * rather than the axis or category bag that dispatch reads.
 *
 * @example
 * describeMap({ …props, id: "country", value: "revenue" }); // "map of revenue by country"
 */
export function describeMap(props: MapProps): string {
  if (props.id !== undefined && props.value !== undefined) {
    return `map of ${props.value} by ${props.id}`;
  }
  const measure =
    props.value === undefined ? "map of points" : `map of ${props.value}`;
  return `${measure} at ${props.lat} and ${props.lon}`;
}

/** A candlestick's four legs, its x and the volume column it overlays. */
function describeCandleChart(props: CandlestickChartProps): string {
  const legs = [props.open, props.high, props.low, props.close].join(", ");
  const volume =
    props.volume === undefined ? "" : `, with volume from ${props.volume}`;
  return `candlestick chart of ${legs} by ${props.x}${volume}`;
}

/** A combo's measures, its x, and which measures read the second axis. */
function describeComboChart(props: ComboChartProps): string {
  const measures = props.measures.map((measure) => measure.y).join(", ");
  const second = props.measures
    .filter((measure) => measure.axis === "y2")
    .map((measure) => measure.y);
  const suffix =
    second.length === 0 ? "" : `, ${second.join(", ")} on the second axis`;
  return `combo chart of ${measures} by ${props.x}${suffix}`;
}

/**
 * The description of a chart that binds `category`/`value`: a pie with a
 * hole reads as a donut, and a treemap with a `group` names the parent level
 * above the category the rectangles sit under.
 */
function describeCategoryChart(
  type: ChartKind,
  props: CategoryShareChartProps | TreemapChartProps | RadialChartProps,
): string {
  const innerRadius =
    "innerRadius" in props ? Number(props.innerRadius) : Number.NaN;
  const kind = type === "pie" && innerRadius > 0 ? "donut" : type;
  const group = "group" in props ? props.group : undefined;
  if (group === undefined) {
    return `${kind} chart of ${props.value} by ${props.category}`;
  }
  return `${kind} chart of ${props.value} by ${props.category}, grouped by ${group}`;
}

// Series names and x values are data — they land in the tooltip HTML, so
// they must not arrive with markup intact.
export function escapeHtml(input: unknown): string {
  if (input === null || input === undefined) return "";
  // Escapes all five HTML-significant characters, in order.
  // nosemgrep: javascript.audit.detect-replaceall-sanitization
  return String(input)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
