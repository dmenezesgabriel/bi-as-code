import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { toLinearSrgb } from "../../src/engine/contrast-ratio.js";
import {
  deltaE76,
  minimumSeparation,
  simulateColourVision,
  toCielab,
} from "./palette-separability.js";

/**
 * The palette separability measurement decides whether a series palette is
 * safe for colour-blind readers (ADR-0016), so its own arithmetic has to be
 * trustworthy: a colour differs from itself by nothing, distance does not
 * depend on order, the simulation of normal vision is the identity, every
 * simulated channel stays in gamut, and the closest-pair search never reports
 * more separation than a pair actually has.
 */

const channel = fc.integer({ min: 0, max: 255 });
const colour = fc
  .array(channel, { minLength: 3, maxLength: 3 })
  .map(
    ([red, green, blue]) =>
      `#${[red, green, blue]
        .map((value) => value!.toString(16).padStart(2, "0"))
        .join("")}`,
  );

const VISIONS = ["normal", "protan", "deutan", "tritan"] as const;

describe("deltaE76 invariants", () => {
  it("is zero for a colour against itself", () => {
    fc.assert(
      fc.property(colour, (hex) => {
        const lab = toCielab(simulateColourVision(hex, "normal"));
        expect(deltaE76(lab, lab)).toBe(0);
      }),
    );
  });

  it("does not depend on the order of its two colours", () => {
    fc.assert(
      fc.property(colour, colour, (first, second) => {
        const a = toCielab(simulateColourVision(first, "deutan"));
        const b = toCielab(simulateColourVision(second, "deutan"));
        expect(deltaE76(a, b)).toBeCloseTo(deltaE76(b, a), 12);
      }),
    );
  });

  it("is a finite non-negative distance", () => {
    // CIELAB's L axis spans 100, but the a/b axes carry chroma, so a pair
    // such as dark red against dark blue measures past 100 — the distance is
    // bounded below, not by the black-to-white span.
    fc.assert(
      fc.property(colour, colour, (first, second) => {
        const a = toCielab(simulateColourVision(first, "normal"));
        const b = toCielab(simulateColourVision(second, "normal"));
        expect(Number.isFinite(deltaE76(a, b))).toBe(true);
        expect(deltaE76(a, b)).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});

describe("simulateColourVision invariants", () => {
  it("is the identity for normal vision", () => {
    fc.assert(
      fc.property(colour, (hex) => {
        expect(simulateColourVision(hex, "normal")).toEqual(toLinearSrgb(hex));
      }),
    );
  });

  it("keeps every channel of every vision in the unit cube", () => {
    fc.assert(
      fc.property(colour, fc.constantFrom(...VISIONS), (hex, vision) => {
        for (const value of simulateColourVision(hex, vision)) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});

describe("minimumSeparation invariants", () => {
  it("reports the ΔE of an actual pair in the palette", () => {
    fc.assert(
      fc.property(
        fc.array(colour, { minLength: 2, maxLength: 5 }),
        fc.constantFrom(...VISIONS),
        (palette, vision) => {
          const { deltaE, pair } = minimumSeparation(palette, vision);
          const [first, second] = pair;
          const measured = deltaE76(
            toCielab(simulateColourVision(first!, vision)),
            toCielab(simulateColourVision(second!, vision)),
          );
          expect(deltaE).toBeCloseTo(measured, 9);
          for (let index = 0; index < palette.length; index += 1) {
            for (let other = index + 1; other < palette.length; other += 1) {
              const between = deltaE76(
                toCielab(simulateColourVision(palette[index]!, vision)),
                toCielab(simulateColourVision(palette[other]!, vision)),
              );
              expect(between).toBeGreaterThanOrEqual(deltaE - 1e-9);
            }
          }
        },
      ),
    );
  });
});
