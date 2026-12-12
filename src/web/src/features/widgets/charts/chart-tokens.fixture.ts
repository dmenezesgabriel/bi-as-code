import type { ChartTokens } from "./types";

const LIGHT_SERIES = [
  "#0072b2",
  "#d55e00",
  "#009e73",
  "#cc79a7",
  "#8800ff",
  "#773311",
  "#4433aa",
  "#bb55ff",
] as const;

const DARK_SERIES = [
  "#0072b2",
  "#e69f00",
  "#009e73",
  "#cc79a7",
  "#56b4e9",
  "#d55e00",
  "#f0e442",
  "#8800ff",
] as const;

// `--body-font`'s default: the self-hosted Geist face first, then Tailwind's
// `--font-sans` stack as its fallbacks.
const SANS_STACK = `"Geist", ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"`;

/** The light chart tokens, as `src/web/src/styles.css` defines them. */
export const LIGHT_CHART_TOKENS: ChartTokens = {
  foreground: "#1c1917",
  mutedForeground: "#57534e",
  axis: "#a1a1a1",
  border: "#e7e5e4",
  background: "#ffffff",
  card: "#ffffff",
  popover: "#ffffff",
  popoverBorder: "#e7e5e4",
  labelInside: "#ffffff",
  positive: "#00784f",
  negative: "#c10007",
  series: LIGHT_SERIES,
  scale: ["#0072b2"],
  fontFamily: SANS_STACK,
};

/** The dark chart tokens, as `src/web/src/styles.css` defines them. */
export const DARK_CHART_TOKENS: ChartTokens = {
  foreground: "#f5f5f4",
  mutedForeground: "#a8a29e",
  axis: "#525252",
  border: "#292524",
  background: "#0c0a09",
  card: "#1c1917",
  popover: "#1c1917",
  popoverBorder: "#44403c",
  labelInside: "#0c0a09",
  positive: "#00d492",
  negative: "#ff6467",
  series: DARK_SERIES,
  scale: ["#0072b2"],
  fontFamily: SANS_STACK,
};
