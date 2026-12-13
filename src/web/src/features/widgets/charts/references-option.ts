import { formatValue } from "../value/format";
import type { FormatRange } from "../value/types";
import type {
  ChartReferenceAreaSpec,
  ChartReferenceLineSpec,
  ChartReferencePointSpec,
  ChartReferenceSpec,
  ChartTokens,
  XAxisKind,
} from "./types";

/** The style every annotation line shares: thinner than a data line. */
const REFERENCE_LINE_WIDTH_PX = 1.5;

/** The circle a reference point draws at — the same dot a series marker uses. */
const REFERENCE_POINT_SIZE_PX = 9;

/**
 * What a reference overlay needs from the chart drawing it: the theme's ink,
 * the axis kinds, and the format each value axis reads in with, so a label
 * says `$1.2k` where the ticks say `$1.2k`.
 */
export interface ReferenceOptionContext {
  readonly tokens: ChartTokens;
  readonly xType: XAxisKind;
  readonly yFmt?: string;
  readonly xFmt?: string;
  readonly y2Fmt?: string;
  /** The span the left value axis formats against. */
  readonly yRange?: FormatRange;
  /** The span a numeric x axis formats against. */
  readonly xRange?: FormatRange;
  /** The span the right value axis formats against (combo charts). */
  readonly y2Range?: FormatRange;
}

/**
 * The option fragments a chart's reference marks contribute: silent overlay
 * series appended after the data series (one per mark), the raw values each
 * axis must include, and the phrase the aria description appends. No series
 * is a datum — nothing here enters the tooltip, the legend or a selection.
 */
export interface ReferenceOverlay {
  readonly series: readonly Record<string, unknown>[];
  /** Values a `y` reference reads — the left value axis widens for them. */
  readonly yValues: readonly number[];
  /** Values a `y` reference on `axis="y2"` reads. */
  readonly y2Values: readonly number[];
  /** Values an `x` reference reads — a time axis widens for them. */
  readonly xValues: readonly unknown[];
  /** `, with Plan at 1,200` — empty when nothing is labelled or valued. */
  readonly description: string;
}

/**
 * Builds the reference marks a chart draws: each spec becomes one silent
 * `line` series carrying a `markLine`, `markArea` or `markPoint`, with the
 * theme's ink, a dashed default line and a card-backed label. A y reference
 * outside the data's range still draws — the caller widens the axis with the
 * returned `yValues`, because echarts drops a mark outside its extent.
 *
 * @example
 * referenceOverlay([{ kind: "line", y: 1200, label: "Plan" }], { tokens, xType: "value", yFmt: "usd" })
 * // { series: [{ type: "line", silent: true, markLine: { data: [{ yAxis: 1200 }] } }], … }
 */
export function referenceOverlay(
  specs: readonly ChartReferenceSpec[] | undefined,
  context: ReferenceOptionContext,
): ReferenceOverlay {
  const drawings = (specs ?? []).map((spec) => drawReference(spec, context));
  const phrases = drawings
    .map((drawing) => drawing.phrase)
    .filter((phrase) => phrase !== "");
  return {
    series: drawings.flatMap((drawing) => drawing.series),
    yValues: drawings.flatMap((drawing) => drawing.yValues),
    y2Values: drawings.flatMap((drawing) => drawing.y2Values),
    xValues: drawings.flatMap((drawing) => drawing.xValues),
    description:
      phrases.length === 0 ? "" : `, with ${phrases.join(", with ")}`,
  };
}

/** One mark's drawn series, aria phrase and the values each axis must include. */
interface DrawnReference {
  readonly series: readonly Record<string, unknown>[];
  readonly yValues: readonly number[];
  readonly y2Values: readonly number[];
  readonly xValues: readonly unknown[];
  /** `Plan at 1,200` — empty when the mark carries no label or value. */
  readonly phrase: string;
}

function drawReference(
  spec: ChartReferenceSpec,
  context: ReferenceOptionContext,
): DrawnReference {
  if (spec.kind === "line") return drawLine(spec, context);
  if (spec.kind === "area") return drawArea(spec, context);
  return drawPoint(spec, context);
}

function drawLine(
  spec: ChartReferenceLineSpec,
  context: ReferenceOptionContext,
): DrawnReference {
  const second = spec.axis === "y2";
  const color = spec.color ?? context.tokens.mutedForeground;
  const text = lineText(spec, context);
  const series = overlaySeries(
    {
      markLine: {
        silent: true,
        animation: false,
        symbol: "none",
        emphasis: { disabled: true },
        data: lineData(spec),
        lineStyle: {
          color,
          width: REFERENCE_LINE_WIDTH_PX,
          type: spec.style ?? "dashed",
        },
        label: markLabel(text, color, context, "insideEndBottom"),
      },
    },
    second,
  );
  const values = numericValues(spec);
  return {
    series: [series],
    yValues: second ? [] : values.y,
    y2Values: second ? values.y : [],
    xValues: values.x,
    phrase: describeLine(spec, context),
  };
}

/**
 * A band between every bound given; a bound left out runs to the plot's edge,
 * so a y-only area spans the whole width. The tint is the muted ink at 10%,
 * light enough to read as a region rather than as another series.
 */
function drawArea(
  spec: ChartReferenceAreaSpec,
  context: ReferenceOptionContext,
): DrawnReference {
  const color = spec.color ?? context.tokens.mutedForeground;
  const label = spec.label ?? "";
  const series = overlaySeries({
    markArea: {
      silent: true,
      animation: false,
      emphasis: { disabled: true },
      data: [[bound(spec.xMin, spec.yMin), bound(spec.xMax, spec.yMax)]],
      itemStyle: { color, opacity: 0.1 },
      label: {
        show: label !== "",
        position: "insideTop",
        formatter: () => label,
        color: context.tokens.mutedForeground,
      },
    },
  });
  return {
    series: [series],
    yValues: [spec.yMin, spec.yMax].filter(isFiniteNumber),
    y2Values: [],
    xValues: [spec.xMin, spec.xMax].filter(isSet),
    phrase: label,
  };
}

/**
 * A card-backed label for a mark: shown only when it has text, and never
 * rotated — a line's label sits under its end, inside the plot, so a target
 * at the axis's top cannot clip it.
 */
function markLabel(
  text: string,
  color: string,
  context: ReferenceOptionContext,
  position: string,
): Record<string, unknown> {
  return {
    show: text !== "",
    position,
    rotate: 0,
    formatter: () => text,
    color,
    backgroundColor: context.tokens.card,
    padding: [2, 4],
    borderRadius: 3,
  };
}

/**
 * The dataless silent series a mark rides: no datum, no pointer gesture, no
 * legend item — the chart only draws what the mark declares. `second` binds
 * the right value axis on a two-axis chart.
 */
function overlaySeries(
  mark: Record<string, unknown>,
  second = false,
): Record<string, unknown> {
  return {
    type: "line",
    name: "",
    silent: true,
    data: [],
    ...(second ? { yAxisIndex: 1 } : {}),
    ...mark,
  };
}

/** One markArea corner: only the bounds the author set, never `undefined`. */
function bound(x: unknown, y: unknown): Record<string, unknown> {
  return {
    ...(isSet(x) ? { xAxis: x } : {}),
    ...(isSet(y) ? { yAxis: y } : {}),
  };
}

/**
 * One annotated coordinate: a circular dot in the muted ink, labelled by the
 * author's text alone (the axis already reads the value). A point carries no
 * formatted figure — a label of "Peak Month" is text, not a numeric cell.
 */
function drawPoint(
  spec: ChartReferencePointSpec,
  context: ReferenceOptionContext,
): DrawnReference {
  const color = spec.color ?? context.tokens.mutedForeground;
  const label = spec.label ?? "";
  const series = overlaySeries({
    markPoint: {
      silent: true,
      animation: false,
      emphasis: { disabled: true },
      symbol: "circle",
      symbolSize: REFERENCE_POINT_SIZE_PX,
      data: [{ coord: [spec.x, spec.y] }],
      itemStyle: { color },
      label: markLabel(label, context.tokens.mutedForeground, context, "top"),
    },
  });
  return {
    series: [series],
    yValues: isFiniteNumber(spec.y) ? [spec.y] : [],
    y2Values: [],
    xValues: isSet(spec.x) ? [spec.x] : [],
    phrase: describePoint(spec, context),
  };
}

/** A point's aria phrase: its label (or "a point") and the y it marks. */
function describePoint(
  spec: ChartReferencePointSpec,
  context: ReferenceOptionContext,
): string {
  const name =
    spec.label === undefined || spec.label === "" ? "a point" : spec.label;
  if (!isSet(spec.y)) return name;
  const read = formatValue(spec.y, context.yFmt, context.yRange);
  return `${name} at ${read}`;
}

/** The markLine entries for a y, x or sloped line. */
function lineData(spec: ChartReferenceLineSpec): readonly unknown[] {
  if (isSet(spec.y)) return [{ yAxis: spec.y }];
  if (isSet(spec.x)) return [{ xAxis: spec.x }];
  if (isSloped(spec)) {
    return [[{ coord: [spec.x1, spec.y1] }, { coord: [spec.x2, spec.y2] }]];
  }
  return [];
}

/**
 * The label text: `label (value)` when both exist, the value alone when the
 * author gave no label, the label alone under `hideValue` or a sloped line
 * (a slope names two different values, so there is no single one to print).
 */
function lineText(
  spec: ChartReferenceLineSpec,
  context: ReferenceOptionContext,
): string {
  const value = isSet(spec.y) ? spec.y : spec.x;
  if (!isSet(value) || spec.hideValue === true) return spec.label ?? "";
  const read = formatValue(
    value,
    spec.fmt ?? lineFormat(spec, context),
    lineRange(spec, context),
  );
  return spec.label === undefined || spec.label === ""
    ? read
    : `${spec.label} (${read})`;
}

/** The axis format a line's label falls back on — the y axis for `y`, x for `x`. */
function lineFormat(
  spec: ChartReferenceLineSpec,
  context: ReferenceOptionContext,
): string | undefined {
  if (isSet(spec.y)) {
    return spec.axis === "y2" ? (context.y2Fmt ?? context.yFmt) : context.yFmt;
  }
  return context.xFmt;
}

function lineRange(
  spec: ChartReferenceLineSpec,
  context: ReferenceOptionContext,
): FormatRange | undefined {
  if (isSet(spec.y)) {
    return spec.axis === "y2"
      ? (context.y2Range ?? context.yRange)
      : context.yRange;
  }
  return context.xRange;
}

/** A line's aria phrase: its label (or "a line") and the value it marks. */
function describeLine(
  spec: ChartReferenceLineSpec,
  context: ReferenceOptionContext,
): string {
  const value = isSet(spec.y) ? spec.y : spec.x;
  const name =
    spec.label === undefined || spec.label === "" ? "a line" : spec.label;
  if (!isSet(value)) return name;
  const read = formatValue(
    value,
    spec.fmt ?? lineFormat(spec, context),
    lineRange(spec, context),
  );
  return `${name} at ${read}`;
}

function isSloped(spec: ChartReferenceLineSpec): boolean {
  return [spec.x1, spec.y1, spec.x2, spec.y2].every(isSet);
}

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null;
}

/** Every finite number a line reads, split by the axis it belongs to. */
function numericValues(spec: ChartReferenceLineSpec): {
  readonly y: readonly number[];
  readonly x: readonly unknown[];
} {
  const y = [spec.y, spec.y1, spec.y2].filter(isFiniteNumber);
  const x = [spec.x, spec.x1, spec.x2].filter(isSet);
  return { y, x };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * An axis's `min`/`max` callbacks: each reads the extent echarts computed
 * from the data and returns the wider one. They can only ever widen — a
 * reference inside the data's span leaves the axis exactly as it was, so a
 * chart with annotations keeps the ticks it would have had.
 */
export interface AxisExtent {
  readonly min?: (extent: {
    readonly min: number;
    readonly max: number;
  }) => number;
  readonly max?: (extent: {
    readonly min: number;
    readonly max: number;
  }) => number;
}

/**
 * The value-axis extent a set of reference values needs — a target above the
 * data reaches the top of the plot instead of being dropped by echarts'
 * `containData` filter.
 *
 * @example
 * referenceValueExtent([1200]).max?.({ min: 0, max: 1000 }) // 1200
 */
export function referenceValueExtent(values: readonly number[]): AxisExtent {
  if (values.length === 0) return {};
  return {
    min: (extent) => Math.min(extent.min, ...values),
    max: (extent) => Math.max(extent.max, ...values),
  };
}

/**
 * The time-axis extent a set of dates needs: a Date, an epoch number or an
 * ISO date string is read on the UTC clock; anything unparseable is ignored.
 */
export function referenceTimeExtent(values: readonly unknown[]): AxisExtent {
  const stamps = values
    .map(toEpoch)
    .filter((stamp): stamp is number => stamp !== undefined);
  return referenceValueExtent(stamps);
}

/**
 * The x-axis extent for the axis kind a chart draws: a value axis widens over
 * numeric references, a time axis over parsed dates, and a category axis over
 * nothing — a category outside the ordinal domain has no pixel to sit on.
 */
export function referenceXExtent(
  values: readonly unknown[],
  xType: XAxisKind,
): AxisExtent {
  if (xType === "category") return {};
  if (xType === "time") return referenceTimeExtent(values);
  return referenceValueExtent(values.filter(isFiniteNumber));
}

/** One reference x value as epoch millis, or undefined when it is not a date. */
function toEpoch(value: unknown): number | undefined {
  if (value instanceof Date) {
    const stamp = value.getTime();
    return Number.isFinite(stamp) ? stamp : undefined;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== "string") return undefined;
  const stamp = Date.parse(value);
  return Number.isFinite(stamp) ? stamp : undefined;
}
