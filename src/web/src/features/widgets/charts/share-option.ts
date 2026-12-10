import { formatValue } from "../value/format";
import {
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type { CategoryShare, CategorySharesModel } from "./types";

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
 * One named item as echarts reads it, with the author's colour when one is
 * named — the rule every series datum here shares: a `seriesColors` entry
 * becomes the item's own `itemStyle`, everything else falls through to the
 * theme's categorical palette by index. A sankey node carries no value of
 * its own (the engine sums its links), so the shape keeps it optional.
 *
 * @example
 * namedDatum("Marketplace", { Marketplace: "#d55e00" })
 * // { name: "Marketplace", itemStyle: { color: "#d55e00" } }
 */
export function namedDatum(
  name: string,
  seriesColors: Readonly<Record<string, string>> | undefined,
): NamedDatum {
  const color = seriesColors?.[name];
  return color === undefined ? { name } : { name, itemStyle: { color } };
}

/**
 * One category's measure as a drawn rectangle or slice.
 *
 * @example
 * shareDatum({ name: "Direct", category: "Direct", value: 163 }, undefined)
 * // { name: "Direct", value: 163 }
 */
export function shareDatum(
  share: CategoryShare,
  seriesColors: Readonly<Record<string, string>> | undefined,
): ShareDatum {
  return { ...namedDatum(share.name, seriesColors), value: share.value };
}

/**
 * The series data both share charts draw — one item per share, in the
 * query's order — and the leaf list a flat treemap reuses unchanged.
 *
 * @example
 * shareSeriesData(model, { Marketplace: "#d55e00" })
 * // [{ name: "Direct", value: 163 }, { name: "Marketplace", value: 120, … }]
 */
export function shareSeriesData(
  model: CategorySharesModel,
  seriesColors: Readonly<Record<string, string>> | undefined,
): readonly ShareDatum[] {
  return model.shares.map((share) => shareDatum(share, seriesColors));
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
