import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  asNumber,
  threeColumnRowArb as rowArb,
  toRow,
  type MeasureCell,
  type ThreeColumnRow as GenRow,
} from "./property-rows.fixture";
import { toRadial } from "./to-radial";

/**
 * The radial projection's invariants, not one example: it is one cell per
 * (category, series) pair with the last row winning, every series carries
 * exactly one finite non-negative value per first-appearing category, the
 * projection is deterministic, and an unbound `series` yields the one series
 * named after the measure column.
 */

const SPLIT = {
  category: "stage",
  value: "measure",
  series: "channel",
} as const;
const WHOLE = { category: "stage", value: "measure" } as const;

/** The read a radius takes: finite and non-negative, else 0. */
function radialValue(measure: MeasureCell): number {
  const numeric = asNumber(measure);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return numeric;
}

function seriesOf(row: GenRow, split: boolean): string {
  if (!split) return WHOLE.value;
  return row.channel === null ? "Unknown" : String(row.channel);
}

/**
 * The model derived straight from the rule, with no training on the module:
 * first-appearance categories, one cell per (category, series), last row wins.
 */
function expectedModel(
  rows: readonly GenRow[],
  split: boolean,
): {
  categories: unknown[];
  series: Array<{ name: string; values: number[] }>;
} {
  const categories: unknown[] = [];
  const index = new Map<string, number>();
  const cells = new Map<string, Map<number, number>>();
  for (const row of rows) {
    if (row.stage === null) continue;
    const key = String(row.stage);
    if (!index.has(key)) {
      index.set(key, categories.length);
      categories.push(row.stage);
    }
    const name = seriesOf(row, split);
    const values = cells.get(name) ?? new Map<number, number>();
    cells.set(name, values);
    values.set(index.get(key) ?? 0, radialValue(row.measure));
  }
  return {
    categories,
    series: [...cells].map(([name, values]) => ({
      name,
      values: categories.map((_, position) => values.get(position) ?? 0),
    })),
  };
}

describe("toRadial invariants", () => {
  it("matches the last-row-wins cell rule on split and unbound specs", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const resultRows = rows.map(toRow);

        // Act
        const split = toRadial(resultRows, SPLIT);
        const unbound = toRadial(resultRows, WHOLE);

        // Assert
        expect(split).toEqual(expectedModel(rows, true));
        expect(unbound).toEqual(expectedModel(rows, false));
      }),
    );
  });

  it("never repeats a category and keeps first-appearance order", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toRadial(rows.map(toRow), SPLIT);

        // Assert
        const keys = model.categories.map((category) => String(category));
        expect(new Set(keys).size).toBe(keys.length);
        const expectedOrder = [
          ...new Set(
            rows
              .filter((row) => row.stage !== null)
              .map((row) => String(row.stage)),
          ),
        ];
        expect(keys).toEqual(expectedOrder);
      }),
    );
  });

  it("gives every series one finite non-negative value per category", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toRadial(rows.map(toRow), SPLIT);

        // Assert
        for (const series of model.series) {
          expect(series.values).toHaveLength(model.categories.length);
          for (const value of series.values) {
            expect(Number.isFinite(value)).toBe(true);
            expect(value).toBeGreaterThanOrEqual(0);
          }
        }
      }),
    );
  });

  it("projects the same model twice", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Arrange
        const resultRows = rows.map(toRow);

        // Act
        const first = toRadial(resultRows, SPLIT);
        const second = toRadial(resultRows, SPLIT);

        // Assert
        expect(second).toEqual(first);
      }),
    );
  });

  it("emits at most one series, named after the measure, when series is unbound", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toRadial(rows.map(toRow), WHOLE);

        // Assert
        expect(model.series.length).toBeLessThanOrEqual(1);
        for (const series of model.series) {
          expect(series.name).toBe(WHOLE.value);
        }
      }),
    );
  });

  it("never repeats a series name", () => {
    fc.assert(
      fc.property(fc.array(rowArb), (rows) => {
        // Act
        const model = toRadial(rows.map(toRow), SPLIT);

        // Assert
        const names = model.series.map((series) => series.name);
        expect(new Set(names).size).toBe(names.length);
      }),
    );
  });
});
