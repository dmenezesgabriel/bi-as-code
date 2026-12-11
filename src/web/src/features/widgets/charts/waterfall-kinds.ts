import type {
  ChartTokens,
  WaterfallBarKind,
  WaterfallChartProps,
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

/** The words a kind reads by — also the keys `seriesColors` overrides. */
export function waterfallKindLabel(kind: WaterfallBarKind): string {
  return KIND_LABELS[kind];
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
