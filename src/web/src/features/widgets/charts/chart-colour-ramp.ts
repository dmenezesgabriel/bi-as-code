import type { ChartTokens } from "./types";

/**
 * The `inRange` ramp a heatmap or a calendar paints its cells through: the
 * widget's own `colorScale`, or when that is unset or empty the theme's
 * `--chart-scale` (by default one blue stop, so the "no data" end blends
 * into the surface). One colour becomes `[surface, colour]` — a gradient
 * anchored on the surface behind the chart rather than a flat fill; two or
 * more pass through verbatim. Evidence's `getBackgroundAdjustedColorScale`
 * semantics, resolved against the mode's chart tokens.
 *
 * @example
 * colorRamp("#f59e0b", tokens); // ["#ffffff", "#f59e0b"] in light mode
 */
export function colorRamp(
  scale: string | readonly string[] | undefined,
  tokens: ChartTokens,
): readonly string[] {
  const own = scale === undefined ? [] : [scale].flat();
  const colors = own.length === 0 ? tokens.scale : own;
  if (colors.length === 1) return [tokens.background, colors[0]!];
  return colors;
}
