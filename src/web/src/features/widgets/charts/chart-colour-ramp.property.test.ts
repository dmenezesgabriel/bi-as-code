import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { colorRamp } from "./chart-colour-ramp";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import type { ChartTokens } from "./types";
import { cieLightness, contrastRatio, relativeLuminance } from "./colour-math";

/**
 * The sequential ramp's invariants across arbitrary accents: one colour is
 * always exactly two stops, a light surface's low stop clears the WCAG
 * 1.4.11 graphical floor against the card (so a data-low cell never reads
 * as an empty one), a dark surface's low stop does the same, and both ramps
 * stay graded from end to end.
 */

const hexArb = fc
  .tuple(
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
  )
  .map(
    ([r, g, b]) =>
      `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`,
  );

/** A shorthand `#rgb` form of some generators' accents — what a built
 * stylesheet hands over. */
const shorthandArb = fc
  .tuple(
    fc.integer({ min: 0, max: 15 }),
    fc.integer({ min: 0, max: 15 }),
    fc.integer({ min: 0, max: 15 }),
  )
  .map(([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16)).join("")}`);

const anyHexArb = fc.oneof(hexArb, shorthandArb);

const tokensFor = (mode: "light" | "dark"): ChartTokens =>
  mode === "light" ? LIGHT_CHART_TOKENS : DARK_CHART_TOKENS;

describe("colorRamp invariants", () => {
  it("turns any one accent into exactly two stops", () => {
    fc.assert(
      fc.property(anyHexArb, (accent) => {
        for (const mode of ["light", "dark"] as const) {
          // Act
          const stops = colorRamp(accent, tokensFor(mode));

          // Assert
          expect(stops).toHaveLength(2);
        }
      }),
    );
  });

  it("clears the visibility floor at a light surface's low stop", () => {
    fc.assert(
      fc.property(anyHexArb, (accent) => {
        // Act
        const stops = colorRamp(accent, LIGHT_CHART_TOKENS);
        const [low, high] = stops as [string, string];

        // Assert
        // The page surface is the empty state, so the palest data stop must
        // stay above the floor against the card; a pale accent sinks to it.
        expect(
          contrastRatio(low, LIGHT_CHART_TOKENS.card),
          `${accent} → ${low}`,
        ).toBeGreaterThanOrEqual(3);
        // A scale with two equal stops reads as one colour: the darker end
        // is pushed below the palest one when the accent sits too close.
        expect(cieLightness(low)).toBeGreaterThan(cieLightness(high));
        expect(cieLightness(low) - cieLightness(high)).toBeGreaterThanOrEqual(
          29.5,
        );
      }),
    );
  });

  it("clears the visibility floor at a dark surface's low stop", () => {
    fc.assert(
      fc.property(anyHexArb, (accent) => {
        // Act
        const stops = colorRamp(accent, DARK_CHART_TOKENS);
        const [low, high] = stops as [string, string];

        // Assert
        // A lift that reaches pure white is the most it can do; every other
        // stop — including the accent left as it is — clears the floor. The
        // test is on the brightness reached, not on one spelling of white:
        // the same accent can arrive as `#fff` or `#ffffff`.
        const top = relativeLuminance(low) >= 1;
        if (!top) {
          expect(
            contrastRatio(low, DARK_CHART_TOKENS.card),
            `${accent} → ${low}`,
          ).toBeGreaterThanOrEqual(3);
        }
        expect(cieLightness(high)).toBeGreaterThanOrEqual(cieLightness(low));
        // A pale accent already sits near the top, so the floor-to-top
        // spread can only be asked of an accent that starts darker.
        if (!top) {
          expect(relativeLuminance(high)).toBeGreaterThan(
            relativeLuminance(low),
          );
        }
        if (cieLightness(low) <= 51) {
          expect(cieLightness(high) - cieLightness(low)).toBeGreaterThanOrEqual(
            40,
          );
        }
      }),
    );
  });

  it("reads an accent already at white as the top of a dark ramp", () => {
    for (const accent of ["#fff", "#ffffff"]) {
      // Act
      const [low, high] = colorRamp(accent, DARK_CHART_TOKENS) as [
        string,
        string,
      ];

      // Assert
      // No lighter stop exists past white, so both ends sit there.
      expect(relativeLuminance(low)).toBe(1);
      expect(relativeLuminance(high)).toBe(1);
    }
  });

  it("passes a multi-stop scale through untouched in either mode", () => {
    fc.assert(
      fc.property(fc.array(hexArb, { minLength: 2, maxLength: 5 }), (stops) => {
        expect(colorRamp(stops, DARK_CHART_TOKENS)).toEqual(stops);
        expect(colorRamp(stops, LIGHT_CHART_TOKENS)).toEqual(stops);
      }),
    );
  });
});
