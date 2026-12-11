import { describe, expect, it } from "vitest";
import { axisNameFont, axisRotation, truncateAxisName } from "./radial-labels";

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
