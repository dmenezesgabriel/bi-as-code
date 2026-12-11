import { describe, expect, it } from "vitest";
import {
  axisNameFont,
  axisRotation,
  truncateAxisName,
  wrapAxisName,
} from "./radial-labels";

describe("truncateAxisName", () => {
  it("keeps a name at the twenty-character limit intact", () => {
    expect(truncateAxisName("a".repeat(20))).toBe("a".repeat(20));
  });

  it("elides the excess past twenty characters", () => {
    expect(truncateAxisName("a".repeat(21))).toBe(`${"a".repeat(20)}...`);
  });

  it("reads an absent name as empty text rather than the word undefined", () => {
    expect(truncateAxisName(undefined)).toBe("");
  });
});

describe("wrapAxisName", () => {
  it("keeps a short name on one line", () => {
    expect(wrapAxisName("Cart")).toBe("Cart");
  });

  it("breaks two words onto two lines rather than past the line width", () => {
    expect(wrapAxisName("Visited site")).toBe("Visited\nsite");
  });

  it("packs as many whole words per line as the width allows", () => {
    expect(wrapAxisName("Viewed a product")).toBe("Viewed a\nproduct");
  });

  it("elides a single word wider than a line instead of overflowing", () => {
    expect(wrapAxisName("a".repeat(25))).toBe(`${"a".repeat(9)}\u2026`);
  });

  it("collapses whitespace so a data newline never adds a third line", () => {
    expect(wrapAxisName("Added \n to\tcart")).toBe("Added to\ncart");
  });

  it("reads an absent name as empty text rather than the word undefined", () => {
    expect(wrapAxisName(undefined)).toBe("");
  });
});

describe("axisNameFont", () => {
  it("keeps the full size up to ten axes", () => {
    expect(axisNameFont(10)).toBe(12);
  });

  it("steps down once the axes crowd past ten", () => {
    expect(axisNameFont(11)).toBe(10);
  });
});

describe("axisRotation", () => {
  it("keeps angle labels flat up to eight categories", () => {
    expect(axisRotation(8)).toBe(0);
  });

  it("turns angle labels diagonal once they crowd past eight", () => {
    expect(axisRotation(9)).toBe(45);
  });
});
