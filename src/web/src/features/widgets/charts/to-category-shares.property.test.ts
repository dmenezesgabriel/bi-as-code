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
import { toCategoryShares } from "./to-category-shares";

/**
 * The share projection's invariants, not one example: the retained rows are
 * an order-preserving subsequence of the query's rows (nothing is merged,
 * reordered or invented), retention is exactly "a category cell and a
 * finite non-negative measure", the total is the exact sum of the kept
 * measures, the legend map holds one raw cell per distinct name, and
 * projecting the model's own shares again is a no-op. An implementation that
 * "usually" drops the right rows fails the subsequence comparison first.
 */

type GenRow = {
  category: CategoryCell;
  measure: MeasureCell;
};

const rowArb: fc.Arbitrary<GenRow> = fc.record({
  category: categoryCellArb,
  measure: measureArb,
});

const SPEC = { category: "category", value: "measure" } as const;

function isRetained(row: GenRow): boolean {
  if (row.category === null) return false;
  const numeric = asNumber(row.measure);
  return Number.isFinite(numeric) && numeric >= 0;
}

describe("toCategoryShares invariants", () => {
  it("keeps exactly the retained rows, in query order", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const expected = rows
          .filter(isRetained)
          .map((row) => String(row.category));

        // Act
        const model = toCategoryShares(rows.map(toRow), SPEC);

        // Assert
        expect(model.shares.map((share) => share.name)).toEqual(expected);
      }),
    );
  });

  it("totals exactly the kept measures", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const model = toCategoryShares(rows.map(toRow), SPEC);
        const summed = model.shares.reduce(
          (sum, share) => sum + share.value,
          0,
        );

        // Assert
        expect(model.total).toBe(summed);
        expect(Number.isFinite(model.total)).toBe(true);
        expect(model.total).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it("holds one raw category cell per distinct legend name", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toCategoryShares(rows.map(toRow), SPEC);
        const names = new Set(model.shares.map((share) => share.name));

        // Assert
        expect(model.categoryValues.size).toBe(names.size);
        for (const name of names) {
          expect(String(model.categoryValues.get(name))).toBe(name);
        }
      }),
    );
  });

  it("is a no-op on its own output", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const model = toCategoryShares(rows.map(toRow), SPEC);
        const again = toCategoryShares(
          model.shares.map((share) => ({
            category: share.category,
            measure: share.value,
          })),
          SPEC,
        );

        // Assert
        expect(again.shares).toEqual(model.shares);
        expect(again.total).toBe(model.total);
      }),
    );
  });
});
