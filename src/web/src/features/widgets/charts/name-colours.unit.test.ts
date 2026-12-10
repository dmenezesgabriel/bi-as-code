import { describe, expect, it } from "vitest";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { nameColours } from "./name-colours";

const SERIES = LIGHT_CHART_TOKENS.series;

describe("nameColours", () => {
  it("gives each distinct name the palette colour of its first appearance", () => {
    const colours = nameColours(
      ["Direct", "Marketplace", "Partner"],
      undefined,
      LIGHT_CHART_TOKENS,
    );

    expect([...colours]).toEqual([
      ["Direct", SERIES[0]],
      ["Marketplace", SERIES[1]],
      ["Partner", SERIES[2]],
    ]);
  });

  it("keeps a name's colour when the same name appears again", () => {
    const colours = nameColours(
      ["Visited site", "Viewed a product", "Visited site", "Purchased"],
      undefined,
      LIGHT_CHART_TOKENS,
    );

    expect(colours.get("Visited site")).toBe(SERIES[0]);
    expect(colours.get("Viewed a product")).toBe(SERIES[1]);
    expect(colours.get("Purchased")).toBe(SERIES[2]);
    expect(colours.size).toBe(3);
  });

  it("wraps past the palette's length rather than painting nothing", () => {
    const names = Array.from({ length: SERIES.length + 2 }, (_, i) => `n${i}`);
    const colours = nameColours(names, undefined, LIGHT_CHART_TOKENS);

    expect(colours.get("n0")).toBe(SERIES[0]);
    expect(colours.get(`n${SERIES.length}`)).toBe(SERIES[0]);
    expect(colours.get(`n${SERIES.length + 1}`)).toBe(SERIES[1]);
  });

  it("lets the author's seriesColors entry win over the palette slot", () => {
    const colours = nameColours(
      ["Direct", "Marketplace"],
      { Marketplace: "#123456" },
      LIGHT_CHART_TOKENS,
    );

    expect(colours.get("Direct")).toBe(SERIES[0]);
    expect(colours.get("Marketplace")).toBe("#123456");
  });

  it("has a colour for every name it is given, and none for an empty list", () => {
    expect(nameColours([], undefined, LIGHT_CHART_TOKENS).size).toBe(0);

    const colours = nameColours(
      ["Direct", "Marketplace", "Partner"],
      undefined,
      LIGHT_CHART_TOKENS,
    );
    for (const name of ["Direct", "Marketplace", "Partner"]) {
      expect(colours.get(name)).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
