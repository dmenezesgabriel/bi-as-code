import type { BrandColours, ColourMode } from "./types.js";

/**
 * The named theme tokens a brand colour is contrast-checked against. The
 * series tokens are appended separately, by position, because a brand
 * palette lays its colours over them (ADR-0016).
 *
 * @example
 * NAMED_THEME_TOKENS[0]; // → "--primary"
 */
const NAMED_THEME_TOKENS = [
  "--primary",
  "--primary-foreground",
  "--secondary",
  "--background",
  "--foreground",
  "--muted-foreground",
  "--muted-foreground-faded",
  "--ring",
  "--card",
  "--card-mode-background",
  "--positive",
  "--negative",
  "--field",
  "--sidebar",
  "--sidebar-foreground",
  "--chart-label-inside",
] as const;

/** A series colour token, `--chart-1`…`--chart-8`. */
export type SeriesTokenName = `--chart-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;

/** The theme tokens a brand colour is contrast-checked against. */
export type ThemeTokenName =
  (typeof NAMED_THEME_TOKENS)[number] | SeriesTokenName;

/**
 * The series tokens in palette order: a brand palette lays its colours over
 * them by position, so their count is the palette's ceiling (ADR-0016).
 *
 * @example
 * SERIES_TOKENS[0]; // → "--chart-1"
 */
export const SERIES_TOKENS: readonly SeriesTokenName[] = [
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--chart-6",
  "--chart-7",
  "--chart-8",
];

/**
 * Every token a brand colour is contrast-checked against, in declaration
 * order: the named surfaces first, then the series palette.
 *
 * @example
 * THEME_TOKEN_NAMES.length; // → 24
 */
export const THEME_TOKEN_NAMES: readonly ThemeTokenName[] = [
  ...NAMED_THEME_TOKENS,
  ...SERIES_TOKENS,
];

/**
 * The heatmap ramp token: one comma-separated list of colours, the way
 * Tailwind's `--tw-gradient-stops` carries a gradient, since a ramp has no
 * fixed length to number tokens by.
 *
 * @example
 * `${SCALE_TOKEN}: #1e40af, #60a5fa;`; // → "--chart-scale: #1e40af, #60a5fa;"
 */
export const SCALE_TOKEN = "--chart-scale";

/** The value of each checked token, per mode. */
export type ThemeTokens = Readonly<
  Record<ColourMode, Readonly<Record<ThemeTokenName, string>>>
>;

/**
 * The default value of each checked token, per mode. This table is the
 * authority: `src/web/src/styles.css` mirrors it because Storybook and the
 * exported widget's shadow root read the stylesheet, not the engine, and the
 * engine cannot import CSS. The unit test fails when a value, an added name
 * or a removed name drifts on either side.
 *
 * @example
 * DEFAULT_THEME_TOKENS.dark["--background"]; // → "#0c0a09"
 */
export const DEFAULT_THEME_TOKENS: ThemeTokens = {
  light: {
    "--primary": "#1c1917",
    "--primary-foreground": "#ffffff",
    "--secondary": "#e7e5e4",
    "--background": "#ffffff",
    "--foreground": "#1c1917",
    "--muted-foreground": "#57534e",
    "--muted-foreground-faded": "#78716c",
    "--ring": "#78716c",
    "--card": "#ffffff",
    "--card-mode-background": "#fafaf9",
    "--positive": "#00784f",
    "--negative": "#c10007",
    "--field": "#ffffff",
    "--sidebar": "#fafaf9",
    "--sidebar-foreground": "#44403c",
    "--chart-label-inside": "#ffffff",
    "--chart-1": "#0072b2",
    "--chart-2": "#d55e00",
    "--chart-3": "#009e73",
    "--chart-4": "#cc79a7",
    "--chart-5": "#8800ff",
    "--chart-6": "#773311",
    "--chart-7": "#4433aa",
    "--chart-8": "#bb55ff",
  },
  dark: {
    "--primary": "#e7e5e4",
    "--primary-foreground": "#1c1917",
    "--secondary": "#44403c",
    "--background": "#0c0a09",
    "--foreground": "#f5f5f4",
    "--muted-foreground": "#a8a29e",
    "--muted-foreground-faded": "#a8a29e",
    "--ring": "#a8a29e",
    "--card": "#1c1917",
    "--card-mode-background": "#0c0a09",
    "--positive": "#00d492",
    "--negative": "#ff6467",
    "--field": "#1c1917",
    "--sidebar": "#1c1917",
    "--sidebar-foreground": "#d6d3d1",
    "--chart-label-inside": "#0c0a09",
    "--chart-1": "#0072b2",
    "--chart-2": "#e69f00",
    "--chart-3": "#009e73",
    "--chart-4": "#cc79a7",
    "--chart-5": "#56b4e9",
    "--chart-6": "#d55e00",
    "--chart-7": "#f0e442",
    "--chart-8": "#8800ff",
  },
};

/**
 * The theme token each `brand.colors` key replaces.
 *
 * @example
 * BRAND_TOKENS.primary; // → "--primary"
 */
export const BRAND_TOKENS: Readonly<
  Record<keyof BrandColours, ThemeTokenName>
> = {
  primary: "--primary",
  background: "--background",
  positive: "--positive",
  negative: "--negative",
  field: "--field",
  sidebar: "--sidebar",
};
