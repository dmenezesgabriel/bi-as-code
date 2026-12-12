import { describe, expect, it } from "vitest";
import { colorRamp } from "./chart-colour-ramp";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";

describe("colorRamp", () => {
  it("expands one colour to [surface, colour] per mode", () => {
    expect(colorRamp("#f59e0b", LIGHT_CHART_TOKENS)).toEqual([
      "#ffffff",
      "#f59e0b",
    ]);
    expect(colorRamp(["#f59e0b"], DARK_CHART_TOKENS)).toEqual([
      "#0c0a09",
      "#f59e0b",
    ]);
  });

  it("passes two or more colours through verbatim", () => {
    expect(
      colorRamp(["#fef3c7", "#d97706", "#7c2d12"], LIGHT_CHART_TOKENS),
    ).toEqual(["#fef3c7", "#d97706", "#7c2d12"]);
  });

  it("falls back to the theme scale when none is set", () => {
    expect(colorRamp(undefined, LIGHT_CHART_TOKENS)).toEqual([
      "#ffffff",
      "#0072b2",
    ]);
  });

  it("ramps from the surface when the theme scale has one stop", () => {
    const tokens = { ...DARK_CHART_TOKENS, scale: ["#60a5fa"] };
    expect(colorRamp(undefined, tokens)).toEqual(["#0c0a09", "#60a5fa"]);
  });

  it("draws a multi-colour theme scale as written when the widget's is empty", () => {
    const tokens = {
      ...LIGHT_CHART_TOKENS,
      scale: ["#fef3c7", "#1e40af", "#172554"],
    };
    expect(colorRamp([], tokens)).toEqual(["#fef3c7", "#1e40af", "#172554"]);
  });

  it("lets the widget's scale win over the theme's", () => {
    const tokens = { ...LIGHT_CHART_TOKENS, scale: ["#1e40af"] };
    expect(colorRamp("#f59e0b", tokens)).toEqual(["#ffffff", "#f59e0b"]);
  });
});
