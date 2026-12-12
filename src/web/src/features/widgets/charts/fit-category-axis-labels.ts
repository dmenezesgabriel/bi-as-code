import type { EChartsType } from "echarts/core";
import { planCategoryLabels } from "./category-axis-labels";
import { wrapAxisName } from "./radial-labels";

/*
 * The laid-out category axis, read through echarts@6.1.0 internals — the
 * same seam the time-axis fit uses. `getOption()` names the axis' authored
 * options, `convertToPixel` places its categories, and
 * `getModel().getComponent().axis.getLabelModel()` measures text in the font
 * the axis paints.
 */
interface CategoryAxisOption {
  readonly type?: string;
  readonly data?: readonly unknown[];
  readonly axisLabel?: {
    readonly interval?: number | string;
    readonly fontSize?: number;
    readonly formatter?: unknown;
  };
}
interface CategoryAxisModel {
  getLabelModel(): { getTextRect(text: string): { readonly width: number } };
}
interface ChartInternals {
  getModel(): {
    getComponent(
      type: "xAxis",
      index: 0,
    ): { axis?: CategoryAxisModel } | undefined;
  };
}

/** The font an axis label paints in before anything steps it down. */
const DEFAULT_AXIS_FONT_SIZE = 12;

interface AxisFit {
  /** What the chart's own option asked for, before a fit overrode it. */
  readonly authoredFontSize: number;
  readonly authoredFormatter: ((value: unknown) => string) | undefined;
  /** The formatter this fit last wrote, so a new option re-measures. */
  readonly appliedFormatter: unknown;
  readonly widthsPx: readonly number[];
  readonly wrappedWidthsPx: readonly number[];
}

const fits = new WeakMap<EChartsType, AxisFit>();

/**
 * Fits a crowded category axis' names into the slots the chart has now. An
 * axis opts in by asking for every name (`axisLabel.interval: 0`); every
 * other axis keeps the engine's own thinning. The shape is the least
 * intrusive one whose labels fit — flat, wrapped onto two lines, turned 45
 * degrees, then read bottom-up — re-decided on every resize, so a chart that
 * grows gets its flat axis back. Widths are measured once per applied
 * option, in the font that option asked for.
 *
 * @example
 * chart.setOption(option, { notMerge: true });
 * fitCategoryAxisLabels(chart);
 */
export function fitCategoryAxisLabels(chart: EChartsType): void {
  const option = xAxisOption(chart);
  if (option?.axisLabel?.interval !== 0) return;
  if (option.type !== "category" || chart.getWidth() <= 0) return;
  const axis = xAxisModel(chart);
  if (axis === undefined) return;
  const names = (option.data ?? []).map((cell) => String(cell ?? ""));
  if (names.length < 2) return;
  const fit = remember(chart, axis, option, names);
  const plan = planCategoryLabels({
    slotPx: narrowestGap(chart, names),
    baseFontSizePx: fit.authoredFontSize,
    widthsPx: fit.widthsPx,
    wrappedWidthsPx: fit.wrappedWidthsPx,
  });
  const wrapped =
    plan.wrap && plan.widestLabelPx > 0
      ? (value: unknown) => wrapAxisName(String(value ?? ""))
      : undefined;
  const formatter = wrapped ?? fit.authoredFormatter ?? identityLabel;
  chart.setOption({
    xAxis: {
      axisLabel: {
        rotate: plan.rotate,
        fontSize: plan.fontSize ?? fit.authoredFontSize,
        formatter,
      },
    },
  });
  if (wrapped !== undefined)
    fits.set(chart, { ...fit, appliedFormatter: formatter });
}

/** A category axis labels its cells by their text unless told otherwise. */
function identityLabel(value: unknown): string {
  return String(value ?? "");
}

/**
 * The measurements for the option now applied: re-measured whenever the
 * axis' formatter is not the one this fit last wrote, which is exactly when
 * a new option has replaced the axis (a resize keeps the same formatter).
 */
function remember(
  chart: EChartsType,
  axis: CategoryAxisModel,
  option: CategoryAxisOption,
  names: readonly string[],
): AxisFit {
  const formatter = option.axisLabel?.formatter;
  const cached = fits.get(chart);
  if (cached !== undefined && cached.appliedFormatter === formatter)
    return cached;
  const measure = (text: string) => {
    try {
      return axis.getLabelModel().getTextRect(text).width;
    } catch {
      return 0;
    }
  };
  const next: AxisFit = {
    authoredFontSize: option.axisLabel?.fontSize ?? DEFAULT_AXIS_FONT_SIZE,
    authoredFormatter:
      typeof formatter === "function"
        ? (formatter as (value: unknown) => string)
        : undefined,
    appliedFormatter: formatter,
    widthsPx: names.map((name) => measure(name)),
    wrappedWidthsPx: names.map((name) =>
      Math.max(
        ...wrapAxisName(name)
          .split("\n")
          .map((line) => measure(line)),
      ),
    ),
  };
  fits.set(chart, next);
  return next;
}

/** The distance between two neighbouring category centres — the label slot. */
function narrowestGap(chart: EChartsType, names: readonly string[]): number {
  let narrowest = Number.POSITIVE_INFINITY;
  let previous: number | undefined;
  for (const name of names) {
    const x = chart.convertToPixel({ xAxisIndex: 0 }, name);
    if (!Number.isFinite(x)) continue;
    if (previous !== undefined) {
      narrowest = Math.min(narrowest, Math.abs(x - previous));
    }
    previous = x;
  }
  return Number.isFinite(narrowest) ? narrowest : 0;
}

function xAxisOption(chart: EChartsType): CategoryAxisOption | undefined {
  return (chart.getOption() as { xAxis?: CategoryAxisOption[] }).xAxis?.[0];
}

function xAxisModel(chart: EChartsType): CategoryAxisModel | undefined {
  return (chart as unknown as ChartInternals)
    .getModel()
    .getComponent("xAxis", 0)?.axis;
}
