import { formatValue } from "../value/format";
import type { FormatRange } from "../value/types";
import type {
  ChartReferenceLineSpec,
  ChartReferenceSpec,
  ChartTokens,
  XAxisKind,
} from "./types";

/** The style every annotation line shares: thinner than a data line. */
const REFERENCE_LINE_WIDTH_PX = 1.5;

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
  const lines = (specs ?? []).flatMap((spec) =>
    spec.kind === "line" ? [drawLine(spec, context)] : [],
  );
  return {
    series: lines.flatMap((drawing) => drawing.series),
    yValues: lines.flatMap((drawing) => drawing.yValues),
    y2Values: lines.flatMap((drawing) => drawing.y2Values),
    xValues: lines.flatMap((drawing) => drawing.xValues),
    description: describeReferences((specs ?? []).filter(isLine), context),
  };
}

/** One line's drawn series plus the values each axis must include. */
interface DrawnLine {
  readonly series: readonly Record<string, unknown>[];
  readonly yValues: readonly number[];
  readonly y2Values: readonly number[];
  readonly xValues: readonly unknown[];
}

function drawLine(
  spec: ChartReferenceLineSpec,
  context: ReferenceOptionContext,
): DrawnLine {
  const second = spec.axis === "y2";
  const color = spec.color ?? context.tokens.mutedForeground;
  const text = lineText(spec, context);
  const series = {
    type: "line",
    name: "",
    silent: true,
    data: [],
    ...(second ? { yAxisIndex: 1 } : {}),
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
      label: {
        show: text !== "",
        position: "insideEndTop",
        formatter: () => text,
        color,
        backgroundColor: context.tokens.card,
        padding: [2, 4],
        borderRadius: 3,
      },
    },
  };
  const values = numericValues(spec);
  return {
    series: [series],
    yValues: second ? [] : values.y,
    y2Values: second ? values.y : [],
    xValues: values.x,
  };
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

/** The aria phrase naming each line: its label or "a line", and its value. */
function describeReferences(
  specs: readonly ChartReferenceLineSpec[],
  context: ReferenceOptionContext,
): string {
  const phrases = specs.flatMap((spec) => {
    const value = isSet(spec.y) ? spec.y : spec.x;
    const name =
      spec.label === undefined || spec.label === "" ? "a line" : spec.label;
    if (!isSet(value)) return [name];
    const read = formatValue(
      value,
      spec.fmt ?? lineFormat(spec, context),
      lineRange(spec, context),
    );
    return [`${name} at ${read}`];
  });
  return phrases.length === 0 ? "" : `, with ${phrases.join(", with ")}`;
}

function isLine(spec: ChartReferenceSpec): spec is ChartReferenceLineSpec {
  return spec.kind === "line";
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
