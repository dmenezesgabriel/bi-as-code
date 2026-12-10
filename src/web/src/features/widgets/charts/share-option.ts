import { formatValue } from "../value/format";
import {
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type { CategorySharesModel } from "./types";

/** One pie slice / funnel stage as an echarts data item. */
export interface ShareDatum {
  readonly name: string;
  readonly value: number;
  /** The slice's `seriesColors` entry, when the author named one. */
  readonly itemStyle?: { readonly color: string };
}

/**
 * The series data both share charts draw — one item per share, in the
 * query's order. A named `seriesColors` entry becomes the item's own
 * `itemStyle`; the rest inherit the theme's categorical palette by index.
 *
 * @example
 * shareSeriesData(model, { Marketplace: "#d55e00" })
 * // [{ name: "Direct", value: 163 }, { name: "Marketplace", value: 120, … }]
 */
export function shareSeriesData(
  model: CategorySharesModel,
  seriesColors: Readonly<Record<string, string>> | undefined,
): readonly ShareDatum[] {
  return model.shares.map((share) => {
    const color = seriesColors?.[share.name];
    if (color === undefined) return { name: share.name, value: share.value };
    return {
      name: share.name,
      value: share.value,
      itemStyle: { color },
    };
  });
}

/** What a share tooltip reads off the widget's bindings. */
export interface ShareReadout {
  /** The measure column's name — the tooltip's row label. */
  readonly label: string;
  readonly valueFmt?: string;
  /**
   * The slice's share of the whole, already formatted (`"45.9%"`). Omitted
   * by charts whose parts are a sequence rather than shares of a total — a
   * funnel's stages are not a whole.
   */
  readonly percent?: string;
}

/**
 * The item-tooltip body a share chart renders on hover: the category name,
 * its `valueFmt`-formatted measure, and its share when the chart has one.
 * Every interpolated value is escaped — names and formatted cells are data.
 *
 * @example
 * shareTooltipHtml({ name: "Direct", value: 163 }, { label: "orders", percent: "45.9%" })
 * // "Direct<br/>orders: 163 (45.9%)"
 */
export function shareTooltipHtml(
  param: TooltipParam,
  readout: ShareReadout,
): string {
  const amount = `${escapeHtml(readout.label)}: ${escapeHtml(safeFormat(param.value, readout.valueFmt))}`;
  const share =
    readout.percent === undefined ? "" : ` (${escapeHtml(readout.percent)})`;
  return `${escapeHtml(param.name)}<br/>${amount}${share}`;
}

/**
 * A slice's share of the model's total, as `pct1` reads it (`163 / 355` →
 * `"45.9%"`). An all-dropped model has no total, so its share reads `0.0%`
 * rather than dividing by zero.
 *
 * @example
 * sharePercent(163, 355); // "45.9%"
 */
export function sharePercent(value: number, total: number): string {
  return formatValue(total > 0 ? value / total : 0, "pct1");
}

/**
 * Validates a share chart's `valueFmt` against a representative measure — a
 * bad code throws `FormatError` at option-build time, where the widget's
 * state switch renders it as the chart's error face, instead of firing
 * inside an echarts render callback. An empty model probes `0`, so a typo
 * still lands on the error face rather than waiting for the first row.
 *
 * @example
 * assertShareFormats(model, "bogus"); // throws FormatError naming the code
 */
export function assertShareFormats(
  model: CategorySharesModel,
  valueFmt: string | undefined,
): void {
  probeFormat(valueFmt, model.shares[0]?.value ?? 0);
}
