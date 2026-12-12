import type { FormatRange } from "../value/types";
import { DEFAULT_CHART_HEIGHT } from "./chart-height";
import {
  describeChart,
  escapeHtml,
  gridOption,
  probeFormat,
  safeFormat,
  xAxisOption,
  yAxisOption,
  type TooltipParam,
} from "./to-option";
import { inferXType } from "./to-series";
import type {
  ChartOption,
  ChartTokens,
  WaterfallChartProps,
  WaterfallModel,
  WaterfallStep,
  XAxisKind,
} from "./types";
import { axisValueRange } from "./value-range";
import {
  waterfallKindColours,
  waterfallKindLabel,
  type WaterfallKindColours,
} from "./waterfall-kinds";
import {
  CONNECTOR_ALPHA,
  CONNECTOR_WIDTH_PX,
  LABEL_FONT_SIZE,
  LABEL_GAP_PX,
  MIN_BAR_HEIGHT_PX,
  labelFits,
  labelPlacement,
  measureLabelPx,
  requiredAxisFloor,
  resolveBarWidth,
} from "./waterfall-layout";

/**
 * The x tick labels and the grid's bottom inset take about this much of the
 * host height. The axis floor needs the plot's height before the engine has
 * measured the box, so the option build estimates it; a few pixels either way
 * never flips a real page's label placement.
 */
const X_AXIS_CHROME_PX = 24;

/** What echarts hands a custom series' `renderItem`. */
interface RenderItemParams {
  readonly dataIndex: number;
}

/** The slice of echarts' render API a waterfall draws with. */
interface RenderItemApi {
  coord(value: readonly unknown[]): readonly [number, number];
  size(value: readonly unknown[]): readonly [number, number];
}

type RenderItem = (
  params: RenderItemParams,
  api: RenderItemApi,
) =>
  { readonly type: string; readonly children: readonly unknown[] } | undefined;

/** Everything the render pass reads, resolved once per option build. */
interface WaterfallDrawing {
  readonly steps: readonly WaterfallStep[];
  readonly colours: WaterfallKindColours;
  readonly labelTexts: readonly string[];
  readonly showLabels: boolean;
  readonly showConnectors: boolean;
  readonly labelFill: string;
  readonly connectorStroke: string;
  readonly fontFamily: string;
}

/** One bar's plot geometry, in pixels. */
interface BarGeometry {
  readonly centreX: number;
  readonly top: number;
  readonly height: number;
  readonly width: number;
  readonly endY: number;
  readonly slotWidth: number;
}

/**
 * Assembles the `setOption` payload for a waterfall: one `custom` series
 * whose `renderItem` draws the bars, the connectors and the value labels the
 * engine cannot lay out for it, a value axis over the running totals, the
 * grid top a label above the tallest bar needs, and the axis tooltip that
 * reads the projected `WaterfallStep` by `dataIndex` (kind, change, running
 * total). `props` feeds the toggles, the formats and the kind colours; the
 * model already carries the running totals.
 *
 * A below-bar label lowers the axis floor rather than growing the chart's
 * gutter, so side-by-side charts keep aligned baselines whether or not their
 * bridge happens to fall.
 *
 * @example
 * toWaterfallOption(toWaterfall(rows, { x: "stage", y: "amount" }), props, tokens)
 */
export function toWaterfallOption(
  model: WaterfallModel,
  props: WaterfallChartProps,
  tokens: ChartTokens,
): ChartOption {
  assertFormats(model, props);
  const showLabels = props.labels !== false;
  const grid = labelGrid(showLabels);
  const range = axisValueRange(stepValues(model.steps));
  return {
    grid,
    xAxis: waterfallXAxis(model, props),
    yAxis: valueAxis(
      props,
      range,
      axisFloor(model.steps, grid, props, showLabels),
    ),
    series: [
      customSeries(
        model.steps,
        drawing(model.steps, props, tokens, range, showLabels),
      ),
    ],
    tooltip: tooltipOption(model, props, range),
    aria: {
      enabled: true,
      label: { description: describeChart("waterfall", props) },
    },
  };
}

/**
 * Validates every fmt prop at option-build time, where the widget's state
 * switch renders a bad code as the chart's error face instead of firing
 * inside an echarts render callback. `yFmt` probes `0`, so a typo throws
 * before the first row arrives; `xFmt` probes a real x cell, because the
 * codes that fit depend on the column's type.
 */
function assertFormats(
  model: WaterfallModel,
  props: WaterfallChartProps,
): void {
  probeFormat(props.xFmt, model.steps[0]?.x);
  probeFormat(props.yFmt, 0);
}

/** The values the axis formats against: every bar edge, and the zero baseline. */
function stepValues(steps: readonly WaterfallStep[]): number[] {
  return steps.flatMap((step) => [step.start, step.end, 0]);
}

/**
 * The bars' x cells as an axis projection: a `Date` column ticks on `time`,
 * every other cell on `category` — a bridge step is a discrete period, so a
 * numeric x is still a band.
 */
function xProjection(steps: readonly WaterfallStep[]): {
  readonly xDomain: readonly unknown[];
  readonly xType: XAxisKind;
} {
  const xDomain = steps.map((step) => step.x);
  return { xDomain, xType: inferXType(xDomain, "bar") };
}

/**
 * The grid, with its top grown by one label's height so a value label above
 * the tallest bar paints inside the host instead of past its edge.
 */
function labelGrid(showLabels: boolean): Record<string, unknown> {
  const grid = gridOption(false);
  if (!showLabels) return grid;
  return { ...grid, top: Number(grid.top) + LABEL_FONT_SIZE + LABEL_GAP_PX };
}

/**
 * The step axis. A bridge's stages are prose ("New customers"), and a phone
 * width cannot paint six of them flat, so the axis asks for every name
 * (`interval: 0`) and lets the width-aware fit wrap or turn them; every
 * other chart keeps the engine's own thinning.
 */
function waterfallXAxis(
  model: WaterfallModel,
  props: WaterfallChartProps,
): Record<string, unknown> {
  const axis = xAxisOption(xProjection(model.steps), props);
  if (axis.type !== "category") return axis;
  const label = (axis.axisLabel ?? {}) as Record<string, unknown>;
  return { ...axis, axisLabel: { ...label, interval: 0 } };
}

/**
 * The value-axis floor that keeps a below-bar label off the axis line, or
 * `undefined` when the natural floor already leaves room. Only labels need
 * the room, so a chart drawn without them leaves its axis untouched.
 */
function axisFloor(
  steps: readonly WaterfallStep[],
  grid: Record<string, unknown>,
  props: WaterfallChartProps,
  showLabels: boolean,
): number | undefined {
  if (!showLabels) return undefined;
  const extent = stepExtent(steps);
  if (extent === undefined) return undefined;
  return requiredAxisFloor({
    steps,
    extentMin: extent.min,
    extentMax: extent.max,
    plotHeightPx: plotHeight(props.height, grid),
  });
}

/** The data extent a value axis spans, zero included: totals stand on it. */
function stepExtent(
  steps: readonly WaterfallStep[],
): { readonly min: number; readonly max: number } | undefined {
  if (steps.length === 0) return undefined;
  let min = 0;
  let max = 0;
  for (const step of steps) {
    min = Math.min(min, step.start, step.end);
    max = Math.max(max, step.start, step.end);
  }
  return { min, max };
}

/** The plot's height estimate: the host minus the grid's top and the x axis. */
function plotHeight(
  height: number | undefined,
  grid: Record<string, unknown>,
): number {
  const host = height ?? DEFAULT_CHART_HEIGHT;
  return Math.max(0, host - Number(grid.top) - X_AXIS_CHROME_PX);
}

/** The value axis, lowered onto the label floor only when one is needed. */
function valueAxis(
  props: WaterfallChartProps,
  range: FormatRange | undefined,
  floor: number | undefined,
): Record<string, unknown> {
  const axis = yAxisOption(props, false, range);
  if (floor === undefined) return axis;
  return { ...axis, min: floor };
}

/**
 * The one series a waterfall draws. The datum is `[x, start, end]` and the
 * render pass reads the model by `dataIndex`, so the tuple is never the
 * source of a bar's label or colour.
 */
function customSeries(
  steps: readonly WaterfallStep[],
  drawing: WaterfallDrawing,
): Record<string, unknown> {
  return {
    type: "custom",
    // A label above the tallest bar sits in the grid's top reserve, outside
    // the plot rect, so the engine must not clip it.
    clip: false,
    encode: { x: 0, y: [1, 2] },
    data: steps.map((step) => [step.x, step.start, step.end]),
    renderItem: waterfallRenderItem(drawing),
  };
}

/** Everything the render pass needs, resolved once instead of per bar. */
function drawing(
  steps: readonly WaterfallStep[],
  props: WaterfallChartProps,
  tokens: ChartTokens,
  range: FormatRange | undefined,
  showLabels: boolean,
): WaterfallDrawing {
  return {
    steps,
    colours: waterfallKindColours(props, tokens),
    labelTexts: steps.map((step) => stepValueText(step, props.yFmt, range)),
    showLabels,
    showConnectors: props.connectors !== false,
    labelFill: tokens.foreground,
    connectorStroke: tokens.mutedForeground,
    fontFamily: tokens.fontFamily,
  };
}

/**
 * One step's drawn value: a rise reads with its sign, so a label and a
 * tooltip say a bar adds to the running total before the colour does.
 */
function stepValueText(
  step: WaterfallStep,
  fmt: string | undefined,
  range: FormatRange | undefined,
): string {
  const text = safeFormat(step.value, fmt, range);
  if (step.kind !== "increase" || step.value <= 0) return text;
  return text.startsWith("+") ? text : `+${text}`;
}

/**
 * The custom series' render pass: one rect per step between its running
 * totals, a faint connector from each bar's end to the next bar, and the
 * value label at the bar's free end. Geometry comes from `waterfall-layout`,
 * so every rule stays testable without a canvas.
 */
function waterfallRenderItem(drawing: WaterfallDrawing): RenderItem {
  return (params, api) => {
    const step = drawing.steps[params.dataIndex];
    if (step === undefined) return undefined;
    const bar = barGeometry(step, api);
    const next = drawing.steps[params.dataIndex + 1];
    return {
      type: "group",
      children: [
        barNode(step, drawing, bar),
        ...connectorNodes(drawing, next, bar, api),
        ...labelNodes(drawing, step, params.dataIndex, bar),
      ],
    };
  };
}

/** One bar's pixel box: its slot centre, its span and its capped width. */
function barGeometry(step: WaterfallStep, api: RenderItemApi): BarGeometry {
  const [centreX, startY] = api.coord([step.x, step.start]);
  const [, endY] = api.coord([step.x, step.end]);
  const slotWidth = api.size([1, 0])[0];
  return {
    centreX,
    endY,
    slotWidth,
    width: resolveBarWidth(slotWidth),
    top: Math.min(startY, endY),
    // A zero change still marks its running total with a hairline.
    height: Math.max(Math.abs(endY - startY), MIN_BAR_HEIGHT_PX),
  };
}

/** The bar itself: a flat rect in its kind's colour. */
function barNode(
  step: WaterfallStep,
  drawing: WaterfallDrawing,
  bar: BarGeometry,
): Record<string, unknown> {
  return {
    type: "rect",
    shape: {
      x: bar.centreX - bar.width / 2,
      y: bar.top,
      width: bar.width,
      height: bar.height,
    },
    style: { fill: drawing.colours[step.kind] },
  };
}

/**
 * The guide from a bar's end to the next bar's near edge, at the running
 * total the first bar reached. A total's top sits at that level, so the
 * connector meets it without a second rule.
 */
function connectorNodes(
  drawing: WaterfallDrawing,
  next: WaterfallStep | undefined,
  bar: BarGeometry,
  api: RenderItemApi,
): unknown[] {
  if (!drawing.showConnectors || next === undefined) return [];
  const [nextCentreX] = api.coord([next.x, 0]);
  const half = bar.width / 2;
  return [
    {
      type: "line",
      silent: true,
      shape: {
        x1: bar.centreX + half,
        y1: bar.endY,
        x2: nextCentreX - half,
        y2: bar.endY,
      },
      style: {
        stroke: drawing.connectorStroke,
        lineWidth: CONNECTOR_WIDTH_PX,
        opacity: CONNECTOR_ALPHA,
      },
    },
  ];
}

/**
 * The value label at the bar's free end, above a rise or a total and below a
 * fall. Each label is decided on its own width against the slot: a bridge at
 * a width where the short changes fit keeps their numbers and the totals
 * lean on their tooltip, instead of the row going blank.
 */
function labelNodes(
  drawing: WaterfallDrawing,
  step: WaterfallStep,
  index: number,
  bar: BarGeometry,
): unknown[] {
  if (!drawing.showLabels) return [];
  const text = drawing.labelTexts[index] ?? "";
  if (!labelFits(measureLabelPx(text), bar.slotWidth)) return [];
  const above = labelPlacement(step) === "above";
  return [
    {
      type: "text",
      silent: true,
      style: {
        text,
        x: bar.centreX,
        y: above ? bar.top - LABEL_GAP_PX : bar.top + bar.height + LABEL_GAP_PX,
        align: "center",
        verticalAlign: above ? "bottom" : "top",
        fill: drawing.labelFill,
        fontSize: LABEL_FONT_SIZE,
        fontFamily: drawing.fontFamily,
      },
    },
  ];
}

/** The axis tooltip: a shadow band marks the hovered step's slot. */
function tooltipOption(
  model: WaterfallModel,
  props: WaterfallChartProps,
  range: FormatRange | undefined,
): Record<string, unknown> {
  return {
    trigger: "axis",
    axisPointer: { type: "shadow" },
    formatter: (params: TooltipParam | readonly TooltipParam[]) =>
      tooltipHtml(params, model, props, range),
  };
}

function tooltipHtml(
  params: TooltipParam | readonly TooltipParam[],
  model: WaterfallModel,
  props: WaterfallChartProps,
  range: FormatRange | undefined,
): string {
  const first = Array.isArray(params) ? params[0] : params;
  const step =
    first?.dataIndex === undefined ? undefined : model.steps[first.dataIndex];
  if (step === undefined) return "";
  const title = escapeHtml(safeFormat(step.x, props.xFmt));
  return [title, ...tooltipRows(step, props, range)].join("<br/>");
}

/**
 * The kind, the change and the running total. A total is absolute, so it
 * reads as one row; the closing bar the chart appended says so, because it
 * came from the running total rather than from the query.
 */
function tooltipRows(
  step: WaterfallStep,
  props: WaterfallChartProps,
  range: FormatRange | undefined,
): string[] {
  const label = waterfallKindLabel(step.kind);
  if (step.kind === "total") {
    const name = step.isComputedTotal ? `${label} (computed)` : label;
    return [tooltipRow(name, safeFormat(step.value, props.yFmt, range))];
  }
  return [
    tooltipRow(label, stepValueText(step, props.yFmt, range)),
    tooltipRow("Running total", safeFormat(step.end, props.yFmt, range)),
  ];
}

/** One tooltip row; the text is data, so it never arrives with markup intact. */
function tooltipRow(label: string, text: string): string {
  return `${label}: ${escapeHtml(text)}`;
}
