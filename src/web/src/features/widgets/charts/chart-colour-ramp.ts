import {
  cieLightness,
  contrastRatio,
  isHexColour,
  liftToContrast,
  liftToLightness,
  lighten,
  relativeLuminance,
  sinkToContrast,
  sinkToLightness,
} from "./colour-math";
import type { ChartTokens } from "./types";

/** WCAG 2.2 SC 1.4.11's floor for a graphical object that carries data. */
const VISIBILITY_FLOOR = 3;
/** The bright end of a dark-surface ramp, in CIE L* — a pale tint. */
const RAMP_TOP_LIGHTNESS = 91;
/** The least L* a light-surface ramp spans, so it never reads as one colour. */
const MIN_LIGHT_RAMP_SPREAD = 30;
/** Below mid-grey a surface is darker than the text drawn on it. */
const DARK_SURFACE_LUMINANCE = 0.5;

/**
 * The `inRange` ramp a heatmap, a calendar or a map paints its cells through:
 * the widget's own `colorScale`, or when that is unset or empty the theme's
 * `--chart-scale`. Two or more colours pass through verbatim.
 *
 * One colour becomes two stops by the surface it sits on. The page background
 * is always the empty state, so neither stop may be it: a cell at the low end
 * of the scale must not read as a cell with no row. A light surface runs from
 * the palest tint of the accent that still clears WCAG 2.2 SC 1.4.11's 3:1
 * graphical floor against the card to the accent itself (or a darker version
 * when the accent sits too close to that floor to grade). A dark surface runs
 * from the colour (lifted to the floor) to a lighter version of it, since a
 * sequential scale there gains contrast by brightening with value.
 *
 * @example
 * colorRamp("#f59e0b", tokens); // ["#c4800a", "#9c6808"] in light mode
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
    return lightRamp(accent, tokens.card);
  }
  const low = liftToContrast(accent, tokens.card, VISIBILITY_FLOOR);
  const high = liftToLightness(low, RAMP_TOP_LIGHTNESS);
  // A pale accent already sits at the top: brighten the ramp to white rather
  // than return two identical stops.
  return [low, high === low ? "#ffffff" : high];
}

/**
 * A light surface's ramp: its low stop is the palest tint that still clears
 * the floor against the card, and its dark end is the accent when that is
 * clearly darker — otherwise the accent sinks far enough to keep the scale
 * graded.
 */
function lightRamp(accent: string, card: string): readonly string[] {
  const low = palestAtFloor(accent, card);
  const darkEnd = cieLightness(low) - MIN_LIGHT_RAMP_SPREAD;
  const high =
    cieLightness(accent) <= darkEnd ? accent : sinkToLightness(accent, darkEnd);
  return [low, high];
}

/**
 * The palest tint of `accent` that still clears the floor against `card`: a
 * pale accent sinks to the floor first, then every 2%-lighter step that stays
 * above it is taken.
 */
function palestAtFloor(accent: string, card: string): string {
  let colour =
    contrastRatio(accent, card) >= VISIBILITY_FLOOR
      ? accent
      : sinkToContrast(accent, card, VISIBILITY_FLOOR);
  for (let step = 0; step < 50; step++) {
    const lighter = lighten(colour, 0.02);
    if (contrastRatio(lighter, card) < VISIBILITY_FLOOR) return colour;
    colour = lighter;
  }
  return colour;
}
