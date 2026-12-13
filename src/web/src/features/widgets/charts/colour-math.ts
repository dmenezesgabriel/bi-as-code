/** One `#rrggbb` colour's channels, 0–255 each. */
type Rgb = readonly [red: number, green: number, blue: number];

// The built stylesheet minifies `#ffffff` to `#fff`, so both CSS shorthand
// forms reach the chart tokens at runtime — the dev stylesheet only shows the
// long one.
const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Whether `value` is a `#rgb` or `#rrggbb` colour the maths below can read. */
export function isHexColour(value: string): boolean {
  return HEX_COLOUR.test(value);
}

/**
 * The WCAG 2.2 relative luminance of a `#rgb` or `#rrggbb` colour — 0 for
 * black, 1 for white. zrender can parse hex but not `oklch()` (ADR-0014), so
 * every chart colour is hex and the maths stays exact.
 *
 * @example
 * relativeLuminance("#ffffff"); // 1
 */
export function relativeLuminance(hex: string): number {
  const [red, green, blue] = channels(hex);
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/**
 * The WCAG 2.2 contrast ratio of two `#rrggbb` colours, 1…21 — 3 is the
 * floor for a graphical object that carries information (SC 1.4.11).
 *
 * @example
 * contrastRatio("#000000", "#ffffff"); // 21
 */
export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort(
    (left, right) => right - left,
  ) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * The CIE L* lightness of a colour — 0 at black, 100 at white. Perceptual,
 * so a sequential ramp's spread is read on this scale rather than on sRGB.
 *
 * @example
 * cieLightness("#0072b2"); // 46
 */
export function cieLightness(hex: string): number {
  const y = relativeLuminance(hex);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

/**
 * `hex` with its HSL lightness moved by `delta` (−1…1) and clamped at black
 * or white. Keeps the hue and saturation, so an accent brightens or sinks
 * into itself rather than into a different colour family.
 */
function shiftLightness(hex: string, delta: number): string {
  const [red, green, blue] = channels(hex).map((value) => value / 255) as [
    number,
    number,
    number,
  ];
  const [hue, saturation, lightness] = toHsl(red, green, blue);
  const shifted = Math.min(1, Math.max(0, lightness + delta));
  if (saturation === 0) return fromRgb(shifted, shifted, shifted);
  const chroma =
    shifted < 0.5
      ? shifted * (1 + saturation)
      : shifted + saturation - shifted * saturation;
  const base = 2 * shifted - chroma;
  return fromRgb(
    hueToRgb(base, chroma, hue + 1 / 3),
    hueToRgb(base, chroma, hue),
    hueToRgb(base, chroma, hue - 1 / 3),
  );
}

/**
 * `hex` with its HSL lightness raised by `amount` (0…1), clamped at white.
 * Keeps the hue and saturation, so a brand accent brightens into itself
 * rather than into a different family.
 *
 * @example
 * lighten("#0072b2", 0.18); // "#0fa9ff"
 */
export function lighten(hex: string, amount: number): string {
  return shiftLightness(hex, amount);
}

/**
 * `hex` with its HSL lightness lowered by `amount` (0…1), clamped at black.
 * The inverse of `lighten`, so a pale accent darkens into itself on a light
 * surface.
 *
 * @example
 * darken("#f59e0b", 0.1); // "#c57f08"
 */
export function darken(hex: string, amount: number): string {
  return shiftLightness(hex, -amount);
}

/**
 * The first of `hex` and its 2%-lighter steps that clears `floor` against
 * `surface`, or white when even the lightest step cannot. A dark accent on
 * a dark surface lifts until a cell carrying data is distinguishable from
 * the card.
 *
 * @example
 * liftToContrast("#172554", "#1c1917", 3); // "#3661cb"
 */
export function liftToContrast(
  hex: string,
  surface: string,
  floor: number,
): string {
  let lifted = hex;
  for (let step = 0; step < 50; step++) {
    if (contrastRatio(lifted, surface) >= floor) return lifted;
    if (lifted === "#ffffff") return lifted;
    lifted = lighten(lifted, 0.02);
  }
  return lifted;
}

/**
 * The first of `hex` and its 2%-lighter steps whose CIE L* reaches
 * `target`, or white when the lightest step cannot. A ramp's bright end is
 * a pale tint of the accent, so the scale grades over its whole lightness
 * range instead of collapsing into one step.
 *
 * @example
 * liftToLightness("#0072b2", 91); // "#d5f1ff"
 */
export function liftToLightness(hex: string, target: number): string {
  let lifted = hex;
  for (let step = 0; step < 50; step++) {
    if (cieLightness(lifted) >= target) return lifted;
    if (lifted === "#ffffff") return lifted;
    lifted = lighten(lifted, 0.02);
  }
  return lifted;
}

/**
 * The first of `hex` and its 2%-darker steps that clears `floor` against
 * `surface`, or black when even the darkest step cannot. A pale accent on a
 * light surface sinks until a cell carrying data is distinguishable from
 * the card.
 *
 * @example
 * sinkToContrast("#f59e0b", "#ffffff", 3); // "#b45309"
 */
export function sinkToContrast(
  hex: string,
  surface: string,
  floor: number,
): string {
  let sunk = hex;
  for (let step = 0; step < 50; step++) {
    if (contrastRatio(sunk, surface) >= floor) return sunk;
    if (sunk === "#000000") return sunk;
    sunk = darken(sunk, 0.02);
  }
  return sunk;
}

/**
 * The first of `hex` and its 2%-darker steps whose CIE L* reaches `target`
 * going down, or black when the darkest step cannot. A light ramp's dark
 * end stays clearly below its floor tint, so the scale grades.
 *
 * @example
 * sinkToLightness("#0072b2", 30); // "#002c47"
 */
export function sinkToLightness(hex: string, target: number): string {
  let sunk = hex;
  for (let step = 0; step < 50; step++) {
    if (cieLightness(sunk) <= target) return sunk;
    if (sunk === "#000000") return sunk;
    sunk = darken(sunk, 0.02);
  }
  return sunk;
}

/** The three channels of a `#rrggbb` colour, or an error naming the value. */
function channels(hex: string): Rgb {
  if (!HEX_COLOUR.test(hex)) {
    throw new Error(
      `colour "${hex}" is not a #rgb or #rrggbb colour — expected hex such as "#0072b2" or "#07b"`,
    );
  }
  const long =
    hex.length === 4
      ? `#${[...hex.slice(1)].map((nibble) => nibble + nibble).join("")}`
      : hex;
  return [
    Number.parseInt(long.slice(1, 3), 16),
    Number.parseInt(long.slice(3, 5), 16),
    Number.parseInt(long.slice(5, 7), 16),
  ];
}

/** One sRGB channel's linear-light value, per WCAG 2.2. */
function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function toHsl(
  red: number,
  green: number,
  blue: number,
): readonly [hue: number, saturation: number, lightness: number] {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturation =
    lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  return [hueOf(red, green, blue, delta), saturation, lightness];
}

/** The HSL hue, 0…1, of a colour whose largest channel is `max`. */
function hueOf(
  red: number,
  green: number,
  blue: number,
  delta: number,
): number {
  if (red >= green && red >= blue) {
    return ((green - blue) / delta + (green < blue ? 6 : 0)) / 6;
  }
  if (green >= blue) return ((blue - red) / delta + 2) / 6;
  return ((red - green) / delta + 4) / 6;
}

function hueToRgb(base: number, chroma: number, hue: number): number {
  let t = hue;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return base + (chroma - base) * 6 * t;
  if (t < 1 / 2) return chroma;
  if (t < 2 / 3) return base + (chroma - base) * (2 / 3 - t) * 6;
  return base;
}

function fromRgb(red: number, green: number, blue: number): string {
  return `#${[red, green, blue]
    .map((value) =>
      Math.round(Math.min(1, Math.max(0, value)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
