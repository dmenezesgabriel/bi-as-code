import type { ChartTokens } from "./types";

/**
 * The categorical colour of each distinct name a chart draws: the k-th name
 * in first-appearance order takes the palette's k-th colour, and the
 * author's `seriesColors` entry wins over that slot. Keying by name — not
 * by position in the drawn list — is what keeps a category one colour
 * across the page: a channel reads the donut's colour in the sankey, a
 * stage reads the funnel's colour in the treemap, and dropping a legend
 * item never repaints the names that remain.
 *
 * @example
 * nameColours(["Direct", "Marketplace"], undefined, tokens)
 * // Map { "Direct" => "#0072b2", "Marketplace" => "#d55e00" }
 */
export function nameColours(
  names: readonly string[],
  seriesColors: Readonly<Record<string, string>> | undefined,
  tokens: ChartTokens,
): ReadonlyMap<string, string> {
  const colours = new Map<string, string>();
  for (const name of names) {
    if (colours.has(name)) continue;
    colours.set(
      name,
      seriesColors?.[name] ?? paletteSlot(colours.size, tokens),
    );
  }
  return colours;
}

/** The palette colour at `index`, wrapping past the palette's length. */
function paletteSlot(index: number, tokens: ChartTokens): string {
  const { series } = tokens;
  const first = series[0];
  if (first === undefined) {
    throw new Error(
      `chart palette is empty — expected at least one colour in --chart-1`,
    );
  }
  return series[index % series.length] ?? first;
}

/**
 * One named datum painted with the colour its name owns, so the engine
 * never derives a shade from a position it chose.
 *
 * @example
 * paintedDatum("Marketplace", nameColours(names, undefined, tokens))
 * // { name: "Marketplace", itemStyle: { color: "#d55e00" } }
 */
export function paintedDatum(
  name: string,
  colours: ReadonlyMap<string, string>,
): { name: string; itemStyle: { color: string } } {
  const color = colours.get(name);
  if (color === undefined) {
    throw new Error(
      `no colour for "${name}" — expected it in the chart's name list`,
    );
  }
  return { name, itemStyle: { color } };
}
