import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  clampSliderValue,
  resolveSliderBounds,
  sliderPageStep,
  sliderValueCodec,
} from "./slider-value";

/**
 * A slider's bounds are arithmetic its caller trusts: Base UI lays every tick
 * out from `min`, `max` and `step`, so an inverted or non-finite bound is not
 * a cosmetic bug — the thumb cannot be placed. The props an author writes and
 * the column bounds a query derives are independent, so either side can
 * arrive inverted or malformed; the resolver has to hand back an ordered,
 * finite, positive-step box anyway.
 */

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });
const hostile = fc.oneof(
  finite,
  fc.constantFrom(Number.NaN, Infinity, -Infinity),
  fc.option(fc.constantFrom(Number.NaN, Infinity, -Infinity), {
    nil: undefined,
  }),
);

describe("resolveSliderBounds invariants", () => {
  it("returns a finite box and a positive step for any props and derived bounds", () => {
    fc.assert(
      fc.property(
        hostile,
        hostile,
        hostile,
        hostile,
        hostile,
        (dMin, dMax, pMin, pMax, step) => {
          const bounds = resolveSliderBounds(
            { min: dMin, max: dMax },
            { min: pMin, max: pMax, step },
          );
          expect(Number.isFinite(bounds.min)).toBe(true);
          expect(Number.isFinite(bounds.max)).toBe(true);
          expect(bounds.step).toBeGreaterThan(0);
        },
      ),
    );
  });

  it("passes an authored inversion through so the component can report it", () => {
    expect(resolveSliderBounds({}, { min: 100, max: 0 })).toEqual({
      min: 100,
      max: 0,
      step: 1,
    });
  });

  it("replaces a non-finite authored bound with the next source", () => {
    expect(
      resolveSliderBounds(
        { min: 10, max: 20 },
        { min: Number.NaN, max: Infinity },
      ),
    ).toEqual({ min: 10, max: 20, step: 1 });
  });

  it("lets an explicit finite prop win over the derived bound", () => {
    fc.assert(
      fc.property(
        finite,
        finite,
        finite,
        finite,
        (propMin, propMax, derivedMin, derivedMax) => {
          const bounds = resolveSliderBounds(
            { min: derivedMin, max: derivedMax },
            { min: propMin, max: propMax },
          );
          expect(bounds.min + 0).toBe(propMin + 0);
          expect(bounds.max + 0).toBe(propMax + 0);
        },
      ),
    );
  });

  it("falls back to 0..100 only when neither side supplies a finite bound", () => {
    for (const bad of [undefined, Number.NaN, Infinity]) {
      expect(resolveSliderBounds({}, { min: bad, max: bad })).toEqual({
        min: 0,
        max: 100,
        step: 1,
      });
    }
  });
});

describe("clampSliderValue invariants", () => {
  it("keeps a number inside the box", () => {
    fc.assert(
      fc.property(finite, finite, finite, (value, a, b) => {
        const min = Math.min(a, b);
        const max = Math.max(a, b);
        const clamped = clampSliderValue(value, min, max) as number;
        expect(clamped).toBeGreaterThanOrEqual(min);
        expect(clamped).toBeLessThanOrEqual(max);
      }),
    );
  });

  it("keeps a pair ordered and inside the box", () => {
    fc.assert(
      fc.property(finite, finite, finite, finite, (lo, hi, a, b) => {
        const min = Math.min(a, b);
        const max = Math.max(a, b);
        const [clampedLo, clampedHi] = clampSliderValue(
          [lo, hi],
          min,
          max,
        ) as readonly [number, number];
        expect(clampedLo!).toBeLessThanOrEqual(clampedHi!);
        expect(clampedLo!).toBeGreaterThanOrEqual(min);
        expect(clampedHi!).toBeLessThanOrEqual(max);
      }),
    );
  });
});

describe("sliderPageStep invariants", () => {
  it("is a positive whole number of steps", () => {
    fc.assert(
      fc.property(
        // A slider's range is a page's data extent, not a double's; steps
        // stay countable, so the page step's whole-step rule is testable.
        fc.double({
          min: -1e6,
          max: 1e6,
          noNaN: true,
          noDefaultInfinity: true,
        }),
        fc.double({
          min: -1e6,
          max: 1e6,
          noNaN: true,
          noDefaultInfinity: true,
        }),
        fc.double({
          min: 0.01,
          max: 1000,
          noNaN: true,
          noDefaultInfinity: true,
        }),
        (a, b, step) => {
          const min = Math.min(a, b);
          const max = Math.max(a, b);
          const page = sliderPageStep({ min, max, step });
          expect(Number.isFinite(page)).toBe(true);
          expect(page).toBeGreaterThanOrEqual(step * (1 - 1e-9));
          // The jump is a whole count of steps closest to a tenth of the
          // range, so it never drifts more than one step from that target.
          expect(Math.abs(page - (max - min) / 10)).toBeLessThanOrEqual(
            step * (1 + 1e-9),
          );
        },
      ),
    );
  });
});

describe("sliderValueCodec round-trip invariants", () => {
  const roundTrip = (value: number | readonly [number, number]) => {
    const raw = sliderValueCodec.serialize(value);
    return raw === undefined ? undefined : sliderValueCodec.deserialize(raw);
  };

  it("returns every finite number unchanged", () => {
    fc.assert(
      fc.property(finite, (value) => {
        // `-0` and `0` are the same slider position; the URL spells both `0`.
        expect((roundTrip(value) as number) + 0).toBe(value + 0);
      }),
    );
  });

  it("returns every finite pair unchanged", () => {
    fc.assert(
      fc.property(finite, finite, (lo, hi) => {
        expect(roundTrip([lo, hi])).toEqual([lo + 0, hi + 0]);
      }),
    );
  });
});
