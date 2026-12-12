import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  isMonthLabel,
  monthChangeTicks,
  timeTickLabels,
} from "./date-tick-labels";

/**
 * The date axis' label invariants, not one example: every label the axis
 * paints is non-empty, the first tick names its month, a label names a month
 * exactly when it opens a month, and a domain inside one year never spells a
 * year out.
 */

/** A day inside 2026, as the epoch ms a tick carries. */
const dayArb = fc
  .integer({ min: 0, max: 364 })
  .map((offset) => Date.UTC(2026, 0, 1 + offset));

/** Ascending, duplicate-free ticks — the order a pinned axis hands over. */
function ascending(days: readonly number[]): number[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

describe("timeTickLabels — invariants", () => {
  it("labels every tick, naming a month only where one opens", () => {
    fc.assert(
      fc.property(fc.array(dayArb, { maxLength: 24 }), (days) => {
        const ticks = ascending(days);
        if (ticks.length === 0) return;
        const label = timeTickLabels(ticks.map((t) => new Date(t)));
        const labels = ticks.map((tick) => label(tick));

        expect(labels.every((text) => text.length > 0)).toBe(true);
        expect(isMonthLabel(labels[0] ?? "")).toBe(true);
        const boundaries = monthChangeTicks(ticks);
        ticks.forEach((tick, index) => {
          expect(isMonthLabel(labels[index] ?? "")).toBe(
            index === 0 || boundaries.includes(tick),
          );
        });
      }),
    );
  });

  it("spells no year out inside one calendar year", () => {
    fc.assert(
      fc.property(fc.array(dayArb, { maxLength: 24 }), (days) => {
        const ticks = ascending(days);
        const label = timeTickLabels(ticks.map((t) => new Date(t)));

        expect(
          ticks.map((tick) => label(tick)).filter((text) => /\d{4}/.test(text)),
        ).toEqual([]);
      }),
    );
  });

  it("gives the same tick the same label however the domain is ordered", () => {
    fc.assert(
      fc.property(fc.array(dayArb, { minLength: 2, maxLength: 12 }), (days) => {
        const ticks = ascending(days);
        const forward = timeTickLabels(ticks.map((t) => new Date(t)));
        const shuffled = timeTickLabels(
          [...ticks].reverse().map((t) => new Date(t)),
        );

        expect(ticks.map((tick) => shuffled(tick))).toEqual(
          ticks.map((tick) => forward(tick)),
        );
      }),
    );
  });
});
