import { describe, expect, it } from "vitest";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { waterfallKindColours, waterfallKindLabel } from "./waterfall-kinds";

describe("waterfallKindLabel", () => {
  it("names each kind the way a tooltip and the key row read it", () => {
    expect(waterfallKindLabel("increase")).toBe("Increase");
    expect(waterfallKindLabel("decrease")).toBe("Decrease");
    expect(waterfallKindLabel("total")).toBe("Total");
  });
});

describe("waterfallKindColours", () => {
  it("paints a rise, a fall and a total from the token bag", () => {
    expect(waterfallKindColours({}, LIGHT_CHART_TOKENS)).toEqual({
      increase: LIGHT_CHART_TOKENS.positive,
      decrease: LIGHT_CHART_TOKENS.negative,
      total: LIGHT_CHART_TOKENS.series[0],
    });
  });

  it("reads each mode's own tokens, so a theme flip repaints the bars", () => {
    expect(waterfallKindColours({}, DARK_CHART_TOKENS)).toEqual({
      increase: DARK_CHART_TOKENS.positive,
      decrease: DARK_CHART_TOKENS.negative,
      total: DARK_CHART_TOKENS.series[0],
    });
  });

  it("lets seriesColors repaint the kinds by the label they read", () => {
    const colours = waterfallKindColours(
      {
        seriesColors: {
          Increase: "#111111",
          Decrease: "#222222",
          Total: "#333333",
        },
      },
      LIGHT_CHART_TOKENS,
    );

    expect(colours).toEqual({
      increase: "#111111",
      decrease: "#222222",
      total: "#333333",
    });
  });

  it("keeps the token colour for a kind the author did not name", () => {
    const colours = waterfallKindColours(
      { seriesColors: { Total: "#333333" } },
      LIGHT_CHART_TOKENS,
    );

    expect(colours).toEqual({
      increase: LIGHT_CHART_TOKENS.positive,
      decrease: LIGHT_CHART_TOKENS.negative,
      total: "#333333",
    });
  });
});
