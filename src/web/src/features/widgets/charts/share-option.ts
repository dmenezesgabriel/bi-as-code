import { formatValue } from "../value/format";
import { nameColours, paintedDatum } from "./name-colours";
import {
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type { CategorySharesModel, ChartTokens } from "./types";

/** One named data item: the name echarts keys the datum by, plus the
 * author's colour when `seriesColors` names it. */
export interface NamedDatum {
  readonly name: string;
  /** The item's `seriesColors` entry, when the author named one. */
  readonly itemStyle?: { readonly color: string };
}

/** One pie slice / funnel stage / treemap rectangle as an echarts data item. */
export interface ShareDatum extends NamedDatum {
  readonly value: number;
}

/**
 * The series data both share charts draw — one item per share, in the
 * query's order, each painted the colour its name owns. `names` is the
 * chart's whole name list (the data it could draw, unfiltered), so
 * narrowing the rows never repaints the names that remain.
 *
 * @example
 * shareSeriesData(model, undefined, tokens)
 * // [{ name: "Direct", value: 163, itemStyle: { color: "#0072b2" } }, …]
 */
export function shareSeriesData(
  model: CategorySharesModel,
  seriesColors: Readonly<Record<string, string>> | undefined,
  tokens: ChartTokens,
  names: readonly string[] = model.shares.map((share) => share.name),
): readonly ShareDatum[] {
  const colours = nameColours(names, seriesColors, tokens);
  return model.shares.map((share) => ({
    ...paintedDatum(share.name, colours),
    value: share.value,
  }));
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
 * A hovered datum's measure off the engine's tooltip params. Anything that
 * is not a finite number reads as `0`, so a tooltip never prints `NaN`.
 *
 * @example
 * drawnValue("12"); // 0
 */
export function drawnValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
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
