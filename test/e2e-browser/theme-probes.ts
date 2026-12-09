import type { Locator, Page } from "@playwright/test";
import { paintedRgb } from "./contrast.js";
import type { Rgb } from "./contrast.js";
import { expect } from "./dev-server.fixture.js";

export type ColorScheme = "light" | "dark";

/** The theme token values, light and dark, as `src/web/src/styles.css` defines them. */
export const TOKENS: Record<ColorScheme, Record<string, string>> = {
  light: {
    "--background": "#ffffff",
    "--foreground": "#1c1917",
    "--muted": "#f5f5f4",
    "--muted-foreground": "#57534e",
    "--muted-foreground-faded": "#78716c",
    "--accent": "#f5f5f4",
    "--accent-foreground": "#1c1917",
    "--border": "#e7e5e4",
    "--border-strong": "#d6d3d1",
    "--separator": "#d6d3d1",
    "--indicator": "#44403c",
    "--sidebar": "#fafaf9",
    "--sidebar-foreground": "#44403c",
    "--sidebar-accent": "#e7e5e4",
    "--overlay": "rgb(0 0 0 / 20%)",
    "--ring": "#78716c",
    "--popover": "#ffffff",
    "--popover-border": "#e7e5e4",
    "--input": "#d6d3d1",
    "--field": "#ffffff",
    "--label": "#44403c",
    "--primary": "#1c1917",
    "--primary-foreground": "#ffffff",
    "--secondary": "#e7e5e4",
    "--card": "#ffffff",
    "--card-border": "#e7e5e4",
    "--sparkline": "#a8a29e",
    "--link": "#155dfc",
    "--brand": "#154886",
    "--brand-foreground": "#ffffff",
    "--positive": "#00784f",
    "--negative": "#c10007",
    "--info-surface": "#eff6ff",
    "--info-border": "#bedbff",
    "--info-foreground": "#1c398e",
    "--success-surface": "#ecfdf5",
    "--success-border": "#a4f4cf",
    "--success-foreground": "#004f3b",
    "--warning-surface": "#fefce8",
    "--warning-border": "#fff085",
    "--warning-foreground": "#733e0a",
    "--destructive-surface": "#fef2f2",
    "--destructive-border": "#ffc9c9",
    "--destructive-foreground": "#82181a",
    "--chart-axis": "#a1a1a1",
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
    "--background": "#0c0a09",
    "--foreground": "#f5f5f4",
    "--muted": "#1c1917",
    "--muted-foreground": "#a8a29e",
    "--muted-foreground-faded": "#a8a29e",
    "--accent": "#292524",
    "--accent-foreground": "#f5f5f4",
    "--border": "#292524",
    "--border-strong": "#44403c",
    "--separator": "#57534e",
    "--indicator": "#a8a29e",
    "--sidebar": "#1c1917",
    "--sidebar-foreground": "#d6d3d1",
    "--sidebar-accent": "#44403c",
    "--overlay": "rgb(0 0 0 / 50%)",
    "--ring": "#a8a29e",
    "--popover": "#1c1917",
    "--popover-border": "#44403c",
    "--input": "#44403c",
    "--field": "#1c1917",
    "--label": "#d6d3d1",
    "--primary": "#e7e5e4",
    "--primary-foreground": "#1c1917",
    "--secondary": "#44403c",
    "--card": "#1c1917",
    "--card-border": "#44403c",
    "--sparkline": "#78716c",
    "--link": "#2b7fff",
    "--brand": "#60a5fa",
    "--brand-foreground": "#1c1917",
    "--positive": "#00d492",
    "--negative": "#ff6467",
    "--info-surface": "#2b7fff1a",
    "--info-border": "#2b7fff33",
    "--info-foreground": "#bedbff",
    "--success-surface": "#00bc7d1a",
    "--success-border": "#00bc7d33",
    "--success-foreground": "#a4f4cf",
    "--warning-surface": "#f0b1001a",
    "--warning-border": "#f0b10033",
    "--warning-foreground": "#fff085",
    "--destructive-surface": "#fb2c361a",
    "--destructive-border": "#fb2c3633",
    "--destructive-foreground": "#ffc9c9",
    "--chart-axis": "#525252",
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

/** A painted chrome colour: which element, which computed property, which token. */
export interface ChromeProbe {
  name: string;
  locate: (page: Page) => Locator;
  property:
    | "backgroundColor"
    | "color"
    | "borderTopColor"
    | "borderBottomColor"
    | "borderRightColor"
    | "borderLeftColor";
  token: string;
}

/**
 * Asserts two painted colours match within one 8-bit step per channel:
 * a translucent tint (`bg-sidebar-accent/60`) is mixed in oklab and then
 * composited, which can round to a neighbouring sRGB value.
 */
export function expectSameColor(
  actual: Rgb,
  expected: Rgb,
  what: string,
): void {
  const off = actual.some((channel, i) => Math.abs(channel - expected[i]!) > 1);
  expect(
    off,
    `${what}: painted ${actual.join(",")}, expected ${expected.join(",")}`,
  ).toBe(false);
}

/**
 * Asserts each probe paints the colour `tokens` holds for its token.
 *
 * @example
 * await expectProbes(page, [{ name: "header rule", locate: (p) => p.locator("header"), property: "borderBottomColor", token: "--border" }], TOKENS.light);
 */
export async function expectProbes(
  page: Page,
  probes: ChromeProbe[],
  tokens: Record<string, string>,
): Promise<void> {
  for (const probe of probes) {
    const computed = await probe
      .locate(page)
      .evaluate(
        (element, property) => getComputedStyle(element)[property],
        probe.property,
      );
    const expected = await paintedRgb(page, tokens[probe.token]!);
    expectSameColor(await paintedRgb(page, computed), expected, probe.name);
  }
}
