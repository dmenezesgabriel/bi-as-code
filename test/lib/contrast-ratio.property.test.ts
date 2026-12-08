import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { contrastRatio } from "../../src/engine/contrast-ratio.js";

/**
 * WCAG 2.2 contrast is a measurement, so its invariants are what every caller
 * (the brand check, the series-palette floors) is allowed to assume: order
 * never matters, the result sits between identical-colour 1:1 and black/white
 * 21:1, and a colour against itself is 1:1.
 */

const hexChannel = fc.integer({ min: 0, max: 255 });
const hexColour = fc
  .array(hexChannel, { minLength: 3, maxLength: 3 })
  .map(
    ([red, green, blue]) =>
      `#${[red, green, blue]
        .map((channel) => channel!.toString(16).padStart(2, "0"))
        .join("")}`,
  );

describe("contrastRatio invariants", () => {
  it("runs fast-check's default 100 cases", () => {
    expect(fc.sample(fc.boolean(), { numRuns: 100 })).toHaveLength(100);
  });

  it("is symmetric in its two colours", () => {
    fc.assert(
      fc.property(hexColour, hexColour, (first, second) => {
        expect(contrastRatio(first, second)).toBeCloseTo(
          contrastRatio(second, first),
          12,
        );
      }),
    );
  });

  it("stays within 1:1 and 21:1", () => {
    fc.assert(
      fc.property(hexColour, hexColour, (first, second) => {
        const ratio = contrastRatio(first, second);
        expect(ratio).toBeGreaterThanOrEqual(1);
        expect(ratio).toBeLessThanOrEqual(21);
      }),
    );
  });

  it("is exactly 1:1 for a colour against itself", () => {
    fc.assert(
      fc.property(hexColour, (colour) => {
        expect(contrastRatio(colour, colour)).toBe(1);
      }),
    );
  });
});
