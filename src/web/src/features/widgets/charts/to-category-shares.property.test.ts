import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Row } from "../../data/types";
import { toCategoryShares } from "./to-category-shares";

/**
 * The share projection's invariants, not one example: the retained rows are
 * an order-preserving subsequence of the query's rows (nothing is merged,
 * reordered or invented), retention is exactly "a category cell and a
 * finite non-negative measure", the total is the exact sum of the kept
 * measures, the legend map holds one raw cell per distinct name, and
 * projecting the model's own shares again is a no-op. The generators mix
 * nullish categories, negative and non-numeric measures and repeated names
 * on purpose; an implementation that "usually" drops the right rows fails
 * the subsequence comparison first.
 */

type GenRow = {
  category: string | number | null;
  measure: number | string | boolean | null | undefined;
};

const rowArb: fc.Arbitrary<GenRow> = fc.record({
  category: fc.oneof(
    fc.stringMatching(/^[a-z]{1,4}$/),
    fc.integer({ min: -5, max: 5 }),
    fc.constant(null),
  ),
  measure: fc.oneof(
    fc.integer({ min: -20, max: 20 }),
    fc.stringMatching(/^\d{1,3}$/),
    fc.constantFrom("many", "", " ", "1.5"),
    fc.constantFrom(true, false, null, undefined),
  ),
});

const SPEC = { category: "category", value: "measure" } as const;

const toRow = (row: GenRow): Row => ({ ...row });

/**
 * The retention rule spelled out independently of the module: a category
 * cell exists, and the measure is a number (or a non-blank numeric string)
 * that is finite and non-negative.
 */
function asNumber(measure: GenRow["measure"]): number {
  if (typeof measure === "number") return measure;
  if (typeof measure === "string" && measure.trim() !== "") {
    return Number(measure);
  }
  return Number.NaN;
}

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
