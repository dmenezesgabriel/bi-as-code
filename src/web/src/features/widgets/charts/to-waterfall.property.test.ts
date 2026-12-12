import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  asNumber,
  categoryCellArb,
  measureArb,
  toRow,
  type CategoryCell,
  type MeasureCell,
} from "./property-rows.fixture";
import type { WaterfallSpec, WaterfallStep } from "./types";
import { toWaterfall } from "./to-waterfall";

/**
 * The waterfall projection's invariants, not one example: a change always
 * starts where the previous bar ended, a total always spans zero, the run
 * never carries a non-finite number, kind and sign agree, at most one
 * computed total exists and it closes the run, and a plain fence's computed
 * total equals the sum of its usable changes.
 */

const PLAIN: WaterfallSpec = { x: "step", y: "amount" };
const MARKED: WaterfallSpec = { ...PLAIN, barType: "kind" };

/** A measure as a result row carries it, including the non-finite edges. */
const waterfallMeasureArb: fc.Arbitrary<MeasureCell> = fc.oneof(
  measureArb,
  fc.constantFrom(Number.NaN, Infinity, -Infinity),
);

type WaterfallRow = {
  readonly step: CategoryCell;
  readonly amount: MeasureCell;
  readonly kind: string | null;
};

const waterfallRowArb: fc.Arbitrary<WaterfallRow> = fc.record({
  step: categoryCellArb,
  amount: waterfallMeasureArb,
  kind: fc.constantFrom("total", "Subtotal", "change", " TOTAL ", null),
});

const changes = (steps: readonly WaterfallStep[]) =>
  steps.filter((step) => step.kind !== "total");

const computedTotals = (steps: readonly WaterfallStep[]) =>
  steps.filter((step) => step.isComputedTotal);

describe("toWaterfall invariants", () => {
  it("starts every change where the previous bar ended", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Act
        const { steps } = toWaterfall(rows.map(toRow), MARKED);

        // Assert
        for (const [index, step] of steps.entries()) {
          if (step.kind === "total") continue;
          const previousEnd = index === 0 ? 0 : steps[index - 1]?.end;
          expect(step.start, `step ${index} (${String(step.x)})`).toBe(
            previousEnd,
          );
        }
      }),
    );
  });

  it("spans every total from zero", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Act
        const { steps } = toWaterfall(rows.map(toRow), MARKED);

        // Assert
        for (const total of steps.filter((step) => step.kind === "total")) {
          expect(total.start).toBe(0);
          expect(total.end).toBe(total.value);
        }
      }),
    );
  });

  it("carries a finite number in every edge and value", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Act
        const { steps } = toWaterfall(rows.map(toRow), MARKED);

        // Assert
        for (const step of steps) {
          expect(Number.isFinite(step.value)).toBe(true);
          expect(Number.isFinite(step.start)).toBe(true);
          expect(Number.isFinite(step.end)).toBe(true);
        }
      }),
    );
  });

  it("keeps kind and sign in agreement", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Act
        const { steps } = toWaterfall(rows.map(toRow), MARKED);

        // Assert
        for (const step of steps) {
          if (step.kind === "decrease") expect(step.value).toBeLessThan(0);
          if (step.kind === "increase")
            expect(step.value).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("appends at most one computed total, and it closes the run", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Act
        const { steps } = toWaterfall(rows.map(toRow), MARKED);
        const totals = computedTotals(steps);

        // Assert
        expect(totals.length).toBeLessThanOrEqual(1);
        if (totals.length === 0) return;
        expect(steps.at(-1)).toBe(totals[0]);
        expect(totals[0]?.kind).toBe("total");
        expect(totals[0]?.end).toBe(steps.at(-2)?.end);
      }),
    );
  });

  it("closes a plain fence on the sum of its usable changes", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Arrange — the rule spelled independently of the module.
        const usable = rows
          .filter((row) => row.step !== null)
          .map((row) => asNumber(row.amount))
          .filter((amount) => Number.isFinite(amount));
        const sum = usable.reduce((total, amount) => total + amount, 0);

        // Act
        const { steps } = toWaterfall(rows.map(toRow), PLAIN);

        // Assert
        if (usable.length === 0) {
          expect(steps).toEqual([]);
          return;
        }
        expect(steps.at(-1)).toMatchObject({
          kind: "total",
          isComputedTotal: true,
          start: 0,
          value: sum,
          end: sum,
        });
        expect(changes(steps)).toHaveLength(usable.length);
      }),
    );
  });

  it("never draws more bars than rows, plus its own total", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Act
        const { steps } = toWaterfall(rows.map(toRow), MARKED);

        // Assert
        expect(steps.length).toBeLessThanOrEqual(rows.length + 1);
      }),
    );
  });

  it("projects the same bridge twice and never mutates the rows", () => {
    fc.assert(
      fc.property(fc.array(waterfallRowArb), (rows) => {
        // Arrange
        const resultRows = rows.map(toRow);

        // Act
        const first = toWaterfall(resultRows, MARKED);
        const second = toWaterfall(resultRows, MARKED);

        // Assert
        expect(second).toEqual(first);
        expect(resultRows).toEqual(rows.map(toRow));
      }),
    );
  });
});
