import type { Row } from "../../data/types";
import type { FormatRange } from "../value/types";
import { SECOND_AXIS_RESERVE_PX, secondAxisOption } from "./second-axis";
import {
  BAR_MAX_WIDTH_PX,
  MARK_SYMBOL_SIZE_PX,
  axisTooltipHtml,
  cellSample,
  chartChromeOption,
  describeChart,
  gridOption,
  lineMarkOption,
  pointTuple,
  probeFormat,
  safeFormat,
  xAxisOption,
  xSample,
  yAxisOption,
  type TooltipParam,
} from "./to-option";
import { toSeries } from "./to-series";
import {
  referenceOverlay,
  referenceValueExtent,
  referenceXExtent,
} from "./references-option";
import type {
  ChartOption,
  ChartReferenceSpec,
  ChartSeries,
  ChartTokens,
  ComboChartProps,
  ComboMark,
  ComboMeasure,
  ComboSpec,
  SeriesChartType,
  SeriesModel,
} from "./types";
import { axisValueRange, seriesValueRange } from "./value-range";

/**
 * Projects result rows into the `SeriesModel` a combo draws: one series per
 * declared measure, named by its column, all sharing one x domain. A bar
 * measure makes a numeric x a band (the bars need discrete slots); line,
 * area and scatter marks alone keep it continuous. The fence owns the SQL
 * and the order, and a column miss throws `ColumnError` naming it.
 *
 * @example
 * toComboSeries(rows, { x: "quarter", measures: [{ y: "revenue", mark: "bar" }] })
 * // { xDomain: ["Q1", "Q2"], xType: "category", series: [{ name: "revenue", … }] }
 */
export function toComboSeries(
  rows: readonly Row[],
  spec: ComboSpec,
): SeriesModel {
  return toSeries(
    rows,
    { x: spec.x, y: spec.measures.map((measure) => measure.y) },
    cartesianType(spec.measures),
  );
}

/**
 * Assembles the `setOption` payload for a combo: each declared measure as
 * its own mark, `y2` measures on a second value axis with the gutter that
 * axis needs, an axis tooltip whose rows read each measure's own `fmt`, the
 * legend once there is more than one measure, and the aria description.
 * `props` feeds the marks, the axis bindings, the formats and the chrome;
 * the model already carries the projected series.
 *
 * @example
 * toComboOption(toComboSeries(rows, spec), { data: "quarters", …spec })
 */
export function toComboOption(
  model: SeriesModel,
  props: ComboChartProps,
  tokens: ChartTokens,
  references?: readonly ChartReferenceSpec[],
): ChartOption {
  assertFormats(model, props);
  const legend = props.legend ?? props.measures.length > 1;
  const second = hasSecondAxis(props.measures);
  const byName = seriesByName(model);
  const left = props.measures.filter((measure) => measure.axis !== "y2");
  const right = props.measures.filter((measure) => measure.axis === "y2");
  const leftRange = axisRange(left, byName);
  const rightRange = axisRange(right, byName);
  const marks = referenceOverlay(references, {
    tokens,
    xType: model.xType,
    yFmt: firstFormat(left),
    y2Fmt: firstFormat(right),
    yRange: leftRange,
    y2Range: rightRange,
    xFmt: props.xFmt,
    xRange: model.xType === "value" ? axisValueRange(model.xDomain) : undefined,
  });
  const axes = comboAxes(model, props, second).map((axis, index) => ({
    ...axis,
    ...referenceValueExtent(
      index === 0 ? marks.yValues : marks.y2Values,
      index === 0 ? leftRange : rightRange,
    ),
  }));
  return {
    grid: gridOption(legend, second ? SECOND_AXIS_RESERVE_PX : undefined),
    xAxis: {
      ...xAxisOption(model, props),
      ...referenceXExtent(marks.xValues, model.xType, model.xDomain),
    },
    yAxis: axes,
    series: [...measureSeries(model, props.measures), ...marks.series],
    ...chartChromeOption(
      undefined,
      legend,
      marks.series.length === 0 ? undefined : model.series.map((s) => s.name),
    ),
    tooltip: {
      trigger: "axis",
      formatter: (params: TooltipParam | readonly TooltipParam[]) =>
        tooltipHtml(params, props),
    },
    aria: {
      enabled: true,
      label: {
        description: describeChart("combo", props) + marks.description,
      },
    },
  };
}

/**
 * A bar needs discrete slots, so a combo that draws one reads its numeric x
 * as a band; a chart of line/area/scatter marks keeps a numeric x
 * continuous, the way `<LineChart>` does.
 */
function cartesianType(measures: readonly ComboMeasure[]): SeriesChartType {
  return measures.some((measure) => measure.mark === "bar") ? "bar" : "line";
}

function hasSecondAxis(measures: readonly ComboMeasure[]): boolean {
  return measures.some((measure) => measure.axis === "y2");
}

/**
 * The value axes in grid order: the left axis over the `y1` measures, then
 * the right axis over the `y2` ones. Each takes the first `fmt` declared on
 * it, so every tick on an axis reads one unit; a measure without one falls
 * through to the range-scaled default.
 */
function comboAxes(
  model: SeriesModel,
  props: ComboChartProps,
  second: boolean,
): Record<string, unknown>[] {
  const byName = seriesByName(model);
  const left = props.measures.filter((measure) => measure.axis !== "y2");
  const axes = [leftAxis(props, left, byName)];
  if (!second) return axes;
  const right = props.measures.filter((measure) => measure.axis === "y2");
  return [...axes, rightAxis(props, right, byName)];
}

function leftAxis(
  props: ComboChartProps,
  measures: readonly ComboMeasure[],
  byName: ReadonlyMap<string, ChartSeries>,
): Record<string, unknown> {
  return yAxisOption(
    { yTitle: props.yTitle, yFmt: firstFormat(measures) },
    false,
    axisRange(measures, byName),
  );
}

function rightAxis(
  props: ComboChartProps,
  measures: readonly ComboMeasure[],
  byName: ReadonlyMap<string, ChartSeries>,
): Record<string, unknown> {
  return secondAxisOption(
    { yTitle: props.y2Title, yFmt: firstFormat(measures) },
    axisRange(measures, byName),
  );
}

function firstFormat(measures: readonly ComboMeasure[]): string | undefined {
  return measures.find((measure) => measure.fmt !== undefined)?.fmt;
}

function axisRange(
  measures: readonly ComboMeasure[],
  byName: ReadonlyMap<string, ChartSeries>,
): FormatRange | undefined {
  return seriesValueRange(declaredSeries(measures, byName));
}

function seriesByName(model: SeriesModel): ReadonlyMap<string, ChartSeries> {
  return new Map(model.series.map((series) => [series.name, series]));
}

/**
 * One series per declared measure, in measure order — a model series no
 * measure names is never drawn, and a measure whose series the model lacks
 * draws nothing.
 */
function measureSeries(
  model: SeriesModel,
  measures: readonly ComboMeasure[],
): Record<string, unknown>[] {
  const byName = seriesByName(model);
  return measures.flatMap((measure) =>
    measureSeriesList(measure, byName).map((series) =>
      measureSeriesOption(series, measure),
    ),
  );
}

function measureSeriesList(
  measure: ComboMeasure,
  byName: ReadonlyMap<string, ChartSeries>,
): readonly ChartSeries[] {
  const series = byName.get(measure.y);
  return series === undefined ? [] : [series];
}

function declaredSeries(
  measures: readonly ComboMeasure[],
  byName: ReadonlyMap<string, ChartSeries>,
): ChartSeries[] {
  return measures.flatMap((measure) => measureSeriesList(measure, byName));
}

function measureSeriesOption(
  series: ChartSeries,
  measure: ComboMeasure,
): Record<string, unknown> {
  return {
    name: series.name,
    type: echartsType(measure.mark),
    yAxisIndex: measure.axis === "y2" ? 1 : 0,
    // Copy points — echarts may reorder/mutate series data; the model belongs
    // to the caller.
    data: series.data.map((point) => [...point]),
    ...markOption(measure.mark),
    emphasis: markEmphasis(measure.mark),
  };
}

function echartsType(mark: ComboMark): ComboMark | "line" {
  return mark === "area" ? "line" : mark;
}

/** The mark's own shape keys — a bar's width, a line's marker, a scatter's point. */
function markOption(mark: ComboMark): Record<string, unknown> {
  if (mark === "bar") return { barMaxWidth: BAR_MAX_WIDTH_PX };
  if (mark === "scatter") return { symbolSize: MARK_SYMBOL_SIZE_PX };
  if (mark === "area") return { ...lineMarkOption(false), areaStyle: {} };
  return lineMarkOption(false);
}

/** A hovered measure stands out from the others; a line also thickens. */
function markEmphasis(mark: ComboMark): Record<string, unknown> {
  if (mark === "scatter") return { focus: "series" };
  const line = mark === "line" || mark === "area";
  return {
    focus: "series",
    blurScope: "coordinateSystem",
    ...(line ? { lineStyle: { width: 3 }, itemStyle: { opacity: 1 } } : {}),
  };
}

/**
 * Validates every fmt prop at option-build time, where the widget's state
 * switch renders a bad code as the chart's error face instead of firing
 * inside an echarts render callback. `xFmt` probes a real x cell, because
 * the codes that fit depend on the column's type; a measure's `fmt` probes
 * its own column's first numeric cell.
 */
function assertFormats(model: SeriesModel, props: ComboChartProps): void {
  probeFormat(props.xFmt, xSample(model));
  const byName = seriesByName(model);
  for (const measure of props.measures) {
    probeFormat(measure.fmt, cellSample(measureSeriesList(measure, byName), 1));
  }
}

/** The axis tooltip: the period as title, then one row per measure. */
function tooltipHtml(
  params: TooltipParam | readonly TooltipParam[],
  props: ComboChartProps,
): string {
  const measures = new Map(
    props.measures.map((measure) => [measure.y, measure]),
  );
  return axisTooltipHtml(params, props.xFmt, (param) =>
    safeFormat(pointTuple(param)[1], measures.get(param.seriesName ?? "")?.fmt),
  );
}
