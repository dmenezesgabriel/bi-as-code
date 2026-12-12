import type {
  ChartTokens,
  WaterfallBarKind,
  WaterfallChartProps,
  WaterfallModel,
} from "./types";

/**
 * The presentation contract each waterfall bar kind shares: the word a
 * tooltip and the plot's key row read it by, and the colour it paints. The
 * key row renders outside the canvas, so the swatch and the bar must resolve
 * through the same function or a theme flip splits them.
 */

const KIND_LABELS: Readonly<Record<WaterfallBarKind, string>> = {
  increase: "Increase",
  decrease: "Decrease",
  total: "Total",
};

/**
 * The order a key row reads: the rises, the falls, then the totals they land
 * on. A reader scans a bridge the way the bars sit, not the way the query
 * happened to return them.
 */
const KEY_KIND_ORDER: readonly WaterfallBarKind[] = [
  "increase",
  "decrease",
  "total",
];

/** The words a kind reads by — also the keys `seriesColors` overrides. */
export function waterfallKindLabel(kind: WaterfallBarKind): string {
  return KIND_LABELS[kind];
}

/**
 * The kinds a drawn bridge actually contains, in key-row order. A kind the
 * bridge never drew gets no entry: a "Decrease" swatch over a bridge that
 * only rose names a colour the reader cannot find on the plot.
 *
 * @example
 * waterfallKeyKinds(toWaterfall(rows, { x: "stage", y: "amount" }))
 * // ["increase", "decrease", "total"]
 */
export function waterfallKeyKinds(model: WaterfallModel): WaterfallBarKind[] {
  const drawn = new Set(model.steps.map((step) => step.kind));
  return KEY_KIND_ORDER.filter((kind) => drawn.has(kind));
}

/** One colour per kind, resolved for the current mode. */
export type WaterfallKindColours = Readonly<Record<WaterfallBarKind, string>>;

/**
 * The colour each kind paints: a rise is the page's positive token, a fall
 * its negative one and a total the first palette colour, unless
 * `seriesColors` names the kind by its label.
 *
 * @example
 * waterfallKindColours({ seriesColors: { Total: "#333" } }, tokens)
 * // { increase: tokens.positive, decrease: tokens.negative, total: "#333" }
 */
export function waterfallKindColours(
  props: Pick<WaterfallChartProps, "seriesColors">,
  tokens: ChartTokens,
): WaterfallKindColours {
  return {
    increase: override(props, "increase") ?? tokens.positive,
    decrease: override(props, "decrease") ?? tokens.negative,
    total: override(props, "total") ?? tokens.series[0] ?? tokens.foreground,
  };
}

/** The author's colour for one kind, keyed by the label it reads. */
function override(
  props: Pick<WaterfallChartProps, "seriesColors">,
  kind: WaterfallBarKind,
): string | undefined {
  return props.seriesColors?.[waterfallKindLabel(kind)];
}
