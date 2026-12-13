import {
  isHexColour,
  liftToContrast,
  liftToLightness,
  relativeLuminance,
} from "./colour-math";
import type { ChartTokens } from "./types";

/** WCAG 2.2 SC 1.4.11's floor for a graphical object that carries data. */
const VISIBILITY_FLOOR = 3;
/** The bright end of a dark-surface ramp, in CIE L* — a pale tint. */
const RAMP_TOP_LIGHTNESS = 91;
/** Below mid-grey a surface is darker than the text drawn on it. */
const DARK_SURFACE_LUMINANCE = 0.5;

/**
 * The `inRange` ramp a heatmap or a calendar paints its cells through: the
 * widget's own `colorScale`, or when that is unset or empty the theme's
 * `--chart-scale`. Two or more colours pass through verbatim.
 *
 * One colour becomes two stops by the surface it sits on. A light surface
 * runs from the page background to the colour, so the quietest cell recedes
 * into the page. A dark surface runs from the colour to a lighter version of
 * it: a sequential scale there gains contrast by brightening with value, and
 * a low stop darker than the card would disappear into the empty cell beside
 * it — so the low stop is lifted until it clears WCAG 2.2 SC 1.4.11's 3:1
 * graphical floor against the card. An accent too dark to reach the floor
 * even at white is left as lifted.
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
  if (colors.length >= 2) return colors;
  const accent = colors[0]!;
  // A colour the maths cannot read keeps the surface anchor; every theme
  // and brand colour is hex (`brand-config.ts`), so this only guards a
  // caller handing in a CSS keyword.
  if (!isHexColour(accent)) return [tokens.background, accent];
  if (relativeLuminance(tokens.card) >= DARK_SURFACE_LUMINANCE) {
    return [tokens.background, accent];
  }
  const low = liftToContrast(accent, tokens.card, VISIBILITY_FLOOR);
  const high = liftToLightness(low, RAMP_TOP_LIGHTNESS);
  // A pale accent already sits at the top: brighten the ramp to white rather
  // than return two identical stops.
  return [low, high === low ? "#ffffff" : high];
}
