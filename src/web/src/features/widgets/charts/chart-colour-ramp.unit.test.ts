import { describe, expect, it } from "vitest";
import { colorRamp } from "./chart-colour-ramp";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { contrastRatio, relativeLuminance } from "./colour-math";

describe("colorRamp", () => {
  it("anchors a light surface on the background, accent on top", () => {
    expect(colorRamp("#f59e0b", LIGHT_CHART_TOKENS)).toEqual([
      "#ffffff",
      "#f59e0b",
    ]);
  });

  it("runs a dark surface from a visible dim accent to a bright one", () => {
    const [low, high] = colorRamp("#0072b2", DARK_CHART_TOKENS) as [
      string,
      string,
    ];
    // WCAG 2.2 SC 1.4.11: a cell carrying data must not sink into the card.
    expect(contrastRatio(low, DARK_CHART_TOKENS.card)).toBeGreaterThanOrEqual(
      3,
    );
    expect(low).toBe("#0072b2");
    expect(high).toBe("#0fa9ff");
    expect(relativeLuminance(high)).toBeGreaterThan(relativeLuminance(low));
  });

  it("lifts a dark brand accent to the floor on a dark surface", () => {
    const [low, high] = colorRamp("#172554", DARK_CHART_TOKENS) as [
      string,
      string,
    ];
    expect(contrastRatio(low, DARK_CHART_TOKENS.card)).toBeGreaterThanOrEqual(
      3,
    );
    expect(relativeLuminance(high)).toBeGreaterThan(relativeLuminance(low));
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
    expect(colorRamp(undefined, LIGHT_CHART_TOKENS)).toEqual([
      "#ffffff",
      "#0072b2",
    ]);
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
