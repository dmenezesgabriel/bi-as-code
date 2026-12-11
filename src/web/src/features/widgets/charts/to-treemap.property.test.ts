import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { toCategoryShares } from "./to-category-shares";
import {
  asNumber,
  threeColumnRowArb as rowArb,
  toRow,
  type ThreeColumnRow as GenRow,
} from "./property-rows.fixture";
import { toTreemap } from "./to-treemap";

/**
 * The treemap projection's invariants, not one example: with no `group` the
 * leaves are exactly the category-share projection (same rows, same order,
 * same total — a flat treemap is a pie's shares drawn as rectangles), and
 * with a `group` every retained row lands in its first-appearing group, in
 * query order, with each parent sized by the sum of its children and the
 * total equal to the container's.
 */

const GROUPED = {
  category: "stage",
  value: "measure",
  group: "channel",
} as const;
const FLAT = { category: "stage", value: "measure" } as const;

function isRetained(row: GenRow, grouped: boolean): boolean {
  if (row.stage === null) return false;
  if (grouped && row.channel === null) return false;
  const numeric = asNumber(row.measure);
  return Number.isFinite(numeric) && numeric >= 0;
}

function keptValue(row: GenRow): number {
  return asNumber(row.measure);
}

/** Retained rows in query order, as `[groupName, stageName, value]`. */
function expectedLeaves(
  rows: readonly GenRow[],
  grouped: boolean,
): ReadonlyArray<readonly [string, string, number]> {
  return rows
    .filter((row) => isRetained(row, grouped))
    .map(
      (row) =>
        [String(row.channel), String(row.stage), keptValue(row)] as const,
    );
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

describe("toTreemap flat invariants", () => {
  it("keeps exactly the retained rows, in query order", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const expected = expectedLeaves(rows, false).map(([, stage]) => stage);

        // Act
        const model = toTreemap(rows.map(toRow), FLAT);

        // Assert
        expect(model.kind).toBe("flat");
        if (model.kind !== "flat") return;
        expect(model.leaves.map((leaf) => leaf.name)).toEqual(expected);
      }),
    );
  });

  it("equals the category-share projection it draws", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const resultRows = rows.map(toRow);

        // Act
        const model = toTreemap(resultRows, FLAT);
        const shares = toCategoryShares(resultRows, FLAT);

        // Assert
        if (model.kind !== "flat") throw new Error("expected a flat model");
        expect(model.leaves).toEqual(shares.shares);
        expect(model.total).toBe(shares.total);
      }),
    );
  });

  it("totals exactly the kept measures", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const expected = sum(expectedLeaves(rows, false).map(([, , v]) => v));

        // Act
        const model = toTreemap(rows.map(toRow), FLAT);

        // Assert
        if (model.kind !== "flat") throw new Error("expected a flat model");
        expect(model.total).toBe(expected);
      }),
    );
  });
});

describe("toTreemap grouped invariants", () => {
  it("drops exactly the unretained rows, grouping the rest by first appearance", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const retained = expectedLeaves(rows, true);
        const expectedGroups = [
          ...new Set(retained.map(([channel]) => channel)),
        ];

        // Act
        const model = toTreemap(rows.map(toRow), GROUPED);

        // Assert
        if (model.kind !== "grouped")
          throw new Error("expected a grouped model");
        expect(model.groups.map((group) => group.name)).toEqual(expectedGroups);
        for (const [index, name] of expectedGroups.entries()) {
          const expected = retained
            .filter(([channel]) => channel === name)
            .map(([, stage]) => stage);
          expect(
            model.groups[index]?.children.map((leaf) => leaf.name),
          ).toEqual(expected);
        }
      }),
    );
  });

  it("sizes every parent by the sum of its children", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toTreemap(rows.map(toRow), GROUPED);

        // Assert
        if (model.kind !== "grouped")
          throw new Error("expected a grouped model");
        for (const group of model.groups) {
          expect(group.value).toBe(
            sum(group.children.map((leaf) => leaf.value)),
          );
        }
      }),
    );
  });

  it("totals exactly the kept measures and the parent sizes", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const expected = sum(expectedLeaves(rows, true).map(([, , v]) => v));

        // Act
        const model = toTreemap(rows.map(toRow), GROUPED);

        // Assert
        if (model.kind !== "grouped")
          throw new Error("expected a grouped model");
        expect(model.total).toBe(expected);
        expect(model.total).toBe(sum(model.groups.map((group) => group.value)));
      }),
    );
  });
});
