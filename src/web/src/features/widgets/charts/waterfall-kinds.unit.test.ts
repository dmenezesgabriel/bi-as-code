import { describe, expect, it } from "vitest";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import {
  waterfallKeyKinds,
  waterfallKindColours,
  waterfallKindLabel,
} from "./waterfall-kinds";
import type { WaterfallBarKind, WaterfallModel } from "./types";

/** A bridge of one bar per kind, in the order given. */
function bridge(...kinds: WaterfallBarKind[]): WaterfallModel {
  return {
    steps: kinds.map((kind, x) => ({
      x,
      kind,
      value: 10,
      start: 0,
      end: 10,
      isComputedTotal: false,
    })),
  };
}

describe("waterfallKeyKinds", () => {
  it("names the kinds the bridge drew, in Increase / Decrease / Total order", () => {
    expect(waterfallKeyKinds(bridge("total", "decrease", "increase"))).toEqual([
      "increase",
      "decrease",
      "total",
    ]);
  });

  it("drops a kind the bridge never drew, so the key names no absent colour", () => {
    expect(waterfallKeyKinds(bridge("increase", "increase"))).toEqual([
      "increase",
    ]);
    expect(waterfallKeyKinds(bridge("decrease", "total"))).toEqual([
      "decrease",
      "total",
    ]);
  });

  it("names nothing for an empty bridge", () => {
    expect(waterfallKeyKinds(bridge())).toEqual([]);
  });
});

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
