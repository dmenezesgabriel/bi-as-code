import type { FormatRange } from "../value/types";
import { SECOND_AXIS_RESERVE_PX, secondAxisOption } from "./second-axis";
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
  Candle,
  CandlestickChartProps,
  CandlestickModel,
  ChartOption,
  ChartTokens,
  XAxisKind,
} from "./types";
import { axisValueRange } from "./value-range";

/** A candle body and its volume bar never fill the slot; 50 px reads a quarter at a glance. */
const BAR_MAX_WIDTH = 50;
/** Volume bars fill the bottom third: the axis tops out at three times the tallest one. */
const VOLUME_HEADROOM = 3;
/** Enough tint to read the band without competing with the candle bodies. */
const VOLUME_OPACITY = 0.5;
/** The closing price outlines the body; two pixels keep it visible at phone widths. */
const BORDER_WIDTH = 2;

/** The two spans a candle's tooltip formats its numbers against. */
interface CandleFormats {
  readonly priceRange: FormatRange | undefined;
  readonly volumeRange: FormatRange | undefined;
}

/**
 * Assembles the `setOption` payload for a candlestick: the price series as
 * echarts candles over a scaled value axis, an optional volume bar series on
 * a second value axis capped at three times its tallest bar, an axis tooltip
 * that reads the named `Candle` record, and the aria description. `props`
 * feeds the formats, the up/down colours and the volume binding; the model
 * already carries the projected candles.
 *
 * @example
 * toCandlestickOption(toCandlestick(rows, { x: "day", open: "open", … }), props, tokens)
 */
export function toCandlestickOption(
  model: CandlestickModel,
  props: CandlestickChartProps,
  tokens: ChartTokens,
): ChartOption {
  assertFormats(model, props);
  const priceRange = axisValueRange(candleLegs(model.candles));
  const volumeRange = axisValueRange(
    model.candles.map((candle) => candle.volume),
  );
  const hasVolume = props.volume !== undefined;
  const x = xProjection(model.candles);
  const yAxis = [
    priceAxis(props, priceRange),
    ...(hasVolume ? [volumeAxis(props, volumeRange)] : []),
  ];
  const series = [
    candleSeries(model.candles, props, tokens),
    ...(hasVolume ? [volumeSeries(model.candles, tokens)] : []),
  ];
  return {
    grid: gridOption(false, hasVolume ? SECOND_AXIS_RESERVE_PX : undefined),
    xAxis: candleXAxis(x, props),
    yAxis,
    series,
    tooltip: tooltipOption(model, props, { priceRange, volumeRange }),
    aria: {
      enabled: true,
      label: { description: describeChart("candlestick", props) },
    },
  };
}

/**
 * Validates every fmt prop at option-build time, where the widget's state
 * switch renders a bad code as the chart's error face instead of firing
 * inside an echarts render callback. `yFmt`/`volumeFmt` probe `0`, so a typo
 * throws before the first row arrives; `xFmt` probes a real x cell, because
 * the codes that fit depend on the column's type (a date code cannot format
 * a category).
 */
function assertFormats(
  model: CandlestickModel,
  props: CandlestickChartProps,
): void {
  probeFormat(props.xFmt, model.candles[0]?.x);
  probeFormat(props.yFmt, 0);
  probeFormat(props.volumeFmt, 0);
}

/** Every leg of every candle — the span the price axis formats against. */
function candleLegs(candles: readonly Candle[]): number[] {
  return candles.flatMap((candle) => [
    candle.open,
    candle.high,
    candle.low,
    candle.close,
  ]);
}

/**
 * The candles' x cells as an axis projection: a `Date` column ticks on
 * `time`, every other cell on `category` — a candle is a discrete period, so
 * a numeric x is still a band.
 */
function xProjection(candles: readonly Candle[]): {
  readonly xDomain: readonly unknown[];
  readonly xType: XAxisKind;
} {
  const xDomain = candles.map((candle) => candle.x);
  return { xDomain, xType: inferXType(xDomain, "bar") };
}

/**
 * The shared x axis plus the pointer label that names the hovered period:
 * echarts' time pointer would print a full timestamp (`2026-01-05 00:00:00`)
 * while the tooltip prints the date, so both read through `xFmt`.
 */
function candleXAxis(
  x: { readonly xDomain: readonly unknown[]; readonly xType: XAxisKind },
  props: CandlestickChartProps,
): Record<string, unknown> {
  return {
    ...xAxisOption(x, props),
    axisPointer: {
      label: {
        formatter: (params: { readonly value: unknown }) =>
          safeFormat(pointerCell(params.value, x.xType), props.xFmt),
      },
    },
  };
}

/** A time axis hands the pointer its timestamp; a category axis the cell. */
function pointerCell(value: unknown, xType: XAxisKind): unknown {
  if (xType !== "time" || typeof value !== "number") return value;
  return new Date(value);
}

/**
 * The price axis: a scaled value axis, so the candles fill the grid instead
 * of flattening against a zero baseline.
 */
function priceAxis(
  props: CandlestickChartProps,
  range: FormatRange | undefined,
): Record<string, unknown> {
  return { ...yAxisOption(props, false, range), scale: true };
}

/**
 * The volume axis: the second-axis seam on the right, capped at
 * `VOLUME_HEADROOM` times the tallest bar so the band sits in the bottom
 * third. A chart whose candles carry no volume leaves the cap to the engine —
 * a `max` of 0 would collapse the axis.
 */
function volumeAxis(
  props: CandlestickChartProps,
  range: FormatRange | undefined,
): Record<string, unknown> {
  const axis = secondAxisOption({ yFmt: props.volumeFmt ?? "num0" }, range);
  if (range === undefined) return axis;
  return { ...axis, max: range.max * VOLUME_HEADROOM };
}

function candleSeries(
  candles: readonly Candle[],
  props: CandlestickChartProps,
  tokens: ChartTokens,
): Record<string, unknown> {
  const up = props.upColor ?? tokens.positive;
  const down = props.downColor ?? tokens.negative;
  return {
    type: "candlestick",
    yAxisIndex: 0,
    barMaxWidth: BAR_MAX_WIDTH,
    data: candles.map(candleTuple),
    itemStyle: {
      color: up,
      color0: down,
      borderColor: up,
      borderColor0: down,
      borderWidth: BORDER_WIDTH,
    },
  };
}

/**
 * One candle as echarts' `[x, open, close, low, high]` tuple. This is the
 * only place the named record is reordered, so a tooltip or a reader that
 * takes positions 1–4 cannot silently swap the body.
 */
function candleTuple(candle: Candle): readonly unknown[] {
  return [candle.x, candle.open, candle.close, candle.low, candle.high];
}

function volumeSeries(
  candles: readonly Candle[],
  tokens: ChartTokens,
): Record<string, unknown> {
  return {
    type: "bar",
    yAxisIndex: 1,
    barMaxWidth: BAR_MAX_WIDTH,
    // A candle without a volume draws no bar; `null` is an undrawn point on
    // a bar series, while `0` would claim a day of no trading.
    data: candles.map((candle) => [candle.x, candle.volume ?? null]),
    itemStyle: {
      color: tokens.series[0] ?? tokens.foreground,
      opacity: VOLUME_OPACITY,
    },
  };
}

/**
 * The axis tooltip: a crosshair marks the date and the price, and the rows
 * read the projected record rather than the series' tuple.
 */
function tooltipOption(
  model: CandlestickModel,
  props: CandlestickChartProps,
  formats: CandleFormats,
): Record<string, unknown> {
  return {
    trigger: "axis",
    axisPointer: { type: "cross" },
    formatter: (params: TooltipParam | readonly TooltipParam[]) =>
      tooltipHtml(params, model, props, formats),
  };
}

function tooltipHtml(
  params: TooltipParam | readonly TooltipParam[],
  model: CandlestickModel,
  props: CandlestickChartProps,
  formats: CandleFormats,
): string {
  const first = Array.isArray(params) ? params[0] : params;
  const candle =
    first?.dataIndex === undefined ? undefined : model.candles[first.dataIndex];
  if (candle === undefined) return "";
  const title = escapeHtml(safeFormat(candle.x, props.xFmt));
  const rows = legRows(candle, props, formats);
  return [title, ...rows].join("<br/>");
}

/** The four legs, then the volume only when this candle carries one. */
function legRows(
  candle: Candle,
  props: CandlestickChartProps,
  formats: CandleFormats,
): string[] {
  const rows = [
    tooltipRow("Open", candle.open, props.yFmt, formats.priceRange),
    tooltipRow("High", candle.high, props.yFmt, formats.priceRange),
    tooltipRow("Low", candle.low, props.yFmt, formats.priceRange),
    tooltipRow("Close", candle.close, props.yFmt, formats.priceRange),
  ];
  if (candle.volume === undefined) return rows;
  const volume = tooltipRow(
    "Volume",
    candle.volume,
    props.volumeFmt ?? "num0",
    formats.volumeRange,
  );
  return [...rows, volume];
}

/**
 * One tooltip row. An unbound fmt prints the cell as the query returned it —
 * reading a price through the axis' auto preset would round 96.2 to "96" and
 * pad 10 to "10.0"; a bound fmt goes through `formatValue`, the axis range
 * included so an auto base (`usd`) keeps the axis' unit.
 */
function tooltipRow(
  label: string,
  value: number,
  fmt: string | undefined,
  range: FormatRange | undefined,
): string {
  const display =
    fmt === undefined ? String(value) : safeFormat(value, fmt, range);
  return `${label}: ${escapeHtml(display)}`;
}
