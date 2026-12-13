import { describe, expect, it } from "vitest";
import { colorRamp } from "./chart-colour-ramp";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { cieLightness, contrastRatio, relativeLuminance } from "./colour-math";

describe("colorRamp", () => {
  /** The invariants every light-surface ramp holds: a floor at its low stop,
   * the page surface left for the empty state, and a graded scale. */
  function expectLightRamp(accent: string): void {
    const [low, high] = colorRamp(accent, LIGHT_CHART_TOKENS) as [
      string,
      string,
    ];
    expect(
      contrastRatio(low, LIGHT_CHART_TOKENS.card),
      `${accent} → ${low}`,
    ).toBeGreaterThanOrEqual(3);
    expect(low).not.toBe(LIGHT_CHART_TOKENS.background);
    expect(cieLightness(low) - cieLightness(high)).toBeGreaterThanOrEqual(30);
  }

  it("holds a light surface's low stop at the floor, never the page background", () => {
    expectLightRamp("#0072b2");
  });

  it("sinks a pale accent so the light ramp still grades and clears the floor", () => {
    expectLightRamp("#f59e0b");
  });

  it("runs a dark surface from a visible dim accent to a pale tint", () => {
    const [low, high] = colorRamp("#0072b2", DARK_CHART_TOKENS) as [
      string,
      string,
    ];
    // WCAG 2.2 SC 1.4.11: a cell carrying data must not sink into the card.
    expect(contrastRatio(low, DARK_CHART_TOKENS.card)).toBeGreaterThanOrEqual(
      3,
    );
    expect(low).toBe("#0072b2");
    // The ramp must stay graded: at least 40 L* points from end to end, so
    // the low value and the high value are told apart at a glance.
    expect(cieLightness(high) - cieLightness(low)).toBeGreaterThanOrEqual(40);
    expect(relativeLuminance(high)).toBeGreaterThan(relativeLuminance(low));
  });

  it("lifts a dark brand accent to the floor and still grades", () => {
    const [low, high] = colorRamp("#172554", DARK_CHART_TOKENS) as [
      string,
      string,
    ];
    expect(contrastRatio(low, DARK_CHART_TOKENS.card)).toBeGreaterThanOrEqual(
      3,
    );
    expect(cieLightness(high) - cieLightness(low)).toBeGreaterThanOrEqual(40);
  });

  it("passes two or more colours through verbatim", () => {
    expect(
      colorRamp(["#fef3c7", "#d97706", "#7c2d12"], LIGHT_CHART_TOKENS),
    ).toEqual(["#fef3c7", "#d97706", "#7c2d12"]);
    expect(colorRamp(["#fef3c7", "#d97706"], DARK_CHART_TOKENS)).toEqual([
      "#fef3c7",
      "#d97706",
    ]);
  });

  it("falls back to the theme scale when none is set", () => {
    const [low, high] = colorRamp(undefined, LIGHT_CHART_TOKENS) as [
      string,
      string,
    ];
    expect(contrastRatio(low, LIGHT_CHART_TOKENS.card)).toBeGreaterThanOrEqual(
      3,
    );
    expect(cieLightness(low) - cieLightness(high)).toBeGreaterThanOrEqual(30);
  });

  it("ramps a one-stop theme scale the same way", () => {
    const tokens = { ...DARK_CHART_TOKENS, scale: ["#60a5fa"] };
    const [low, high] = colorRamp(undefined, tokens) as [string, string];
    expect(low).toBe("#60a5fa");
    expect(high).not.toBe(low);
  });

  it("draws a multi-colour theme scale as written when the widget's is empty", () => {
    const tokens = {
      ...LIGHT_CHART_TOKENS,
      scale: ["#fef3c7", "#1e40af", "#172554"],
    };
    expect(colorRamp([], tokens)).toEqual(["#fef3c7", "#1e40af", "#172554"]);
  });

  it("lets the widget's scale win over the theme's", () => {
    const tokens = { ...DARK_CHART_TOKENS, scale: ["#1e40af"] };
    const [low] = colorRamp("#f59e0b", tokens) as [string, string];
    expect(contrastRatio(low, tokens.card)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the background anchor for a colour it cannot measure", () => {
    expect(colorRamp("rebeccapurple", DARK_CHART_TOKENS)).toEqual([
      DARK_CHART_TOKENS.background,
      "rebeccapurple",
    ]);
  });
});
