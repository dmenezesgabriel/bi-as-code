import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Row } from "../../data/types";
import { pivotRows } from "./pivot";
import { compareCellValues } from "./sort-rows";

/**
 * The pivot is a pure cross-tab: every row contributes its measure to exactly
 * one (row key, pivot value) cell, cells are dense (an unobserved combination
 * reads zero), row keys keep the query's first-appearance order, and the
 * generated columns are a duplicate-free ascending order under the same value
 * comparator the table sorts with. The generators mix nullish pivot values,
 * nullish measures and repeated keys on purpose; an implementation that
 * "usually" groups right fails the brute-force comparison first.
 */

type GenRow = {
  k1: string;
  k2: number | null;
  pv: string | null;
  m: number | null;
};

const rowArb = fc.record({
  k1: fc.constantFrom("x", "y"),
  k2: fc.option(fc.integer({ min: 0, max: 3 }), { nil: null }),
  pv: fc.option(fc.constantFrom("b", "a", "d", "c"), { nil: null }),
  m: fc.option(fc.integer({ min: -50, max: 50 }), { nil: null }),
});

const keyLabel = (row: GenRow): string =>
  `${row.k1}|${row.k2 === null ? "∅" : row.k2}`;

const rowKeyLabel = (row: Row): string =>
  `${String(row.k1)}|${row.k2 == null ? "∅" : String(row.k2)}`;

/**
 * The expected table, built by filtering the rows for each cell rather than by
 * walking the same grouping the implementation does.
 */
function crossTab(
  rows: readonly GenRow[],
  agg: "sum" | "count",
): Map<string, Map<string, number>> {
  const table = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (row.pv == null) continue;
    const cells = table.get(keyLabel(row)) ?? new Map<string, number>();
    table.set(keyLabel(row), cells);
    if (row.m == null) continue;
    cells.set(row.pv, (cells.get(row.pv) ?? 0) + (agg === "count" ? 1 : row.m));
  }
  return table;
}

const pivotValues = (rows: readonly GenRow[]): string[] => [
  ...new Set(rows.flatMap((row) => (row.pv == null ? [] : [row.pv]))),
];

const assertedCell = (
  result: ReturnType<typeof pivotRows>,
  value: string,
): string => {
  const column = result.columns.find((candidate) => candidate.title === value);
  if (column === undefined) throw new Error(`no generated column for ${value}`);
  return column.id;
};

describe("pivotRows cross-tab invariants", () => {
  it("sums every cell exactly like a brute-force dictionary", () => {
    fc.assert(
      fc.property(fc.array(rowArb, { maxLength: 40 }), (rows) => {
        const result = pivotRows(rows, { pivot: "pv", value: "m" });
        const expected = crossTab(rows, "sum");
        const values = pivotValues(rows).sort(compareCellValues);

        expect(result.columns.map((column) => column.title)).toEqual(values);
        expect(result.rows.map(rowKeyLabel)).toEqual([...expected.keys()]);
        for (const row of result.rows) {
          const cells = expected.get(rowKeyLabel(row))!;
          for (const value of values) {
            expect(row[assertedCell(result, value)]).toBe(
              cells.get(value) ?? 0,
            );
          }
        }
      }),
    );
  });

  it("counts each non-null measure once, so the cells total the counted rows", () => {
    fc.assert(
      fc.property(fc.array(rowArb, { maxLength: 40 }), (rows) => {
        const result = pivotRows(rows, {
          pivot: "pv",
          value: "m",
          agg: "count",
        });
        const expected = crossTab(rows, "count");
        const values = pivotValues(rows).sort(compareCellValues);

        for (const row of result.rows) {
          const cells = expected.get(rowKeyLabel(row))!;
          for (const value of values) {
            expect(row[assertedCell(result, value)]).toBe(
              cells.get(value) ?? 0,
            );
          }
        }
        const counted = rows.filter(
          (row) => row.pv != null && row.m != null,
        ).length;
        const total = result.rows.reduce(
          (sum, row) =>
            sum +
            values.reduce(
              (cellSum, value) =>
                cellSum + (row[assertedCell(result, value)] as number),
              0,
            ),
          0,
        );
        expect(total).toBe(counted);
      }),
    );
  });

  it("groups by any named key subset like a brute-force dictionary", () => {
    const keySets = fc.constantFrom<readonly ("k1" | "k2")[]>(
      ["k1"],
      ["k2"],
      ["k2", "k1"],
    );
    fc.assert(
      fc.property(
        fc.array(rowArb, { maxLength: 40 }),
        keySets,
        (rows, keys) => {
          const result = pivotRows(rows, {
            pivot: "pv",
            value: "m",
            keys: [...keys],
          });
          const values = pivotValues(rows).sort(compareCellValues);
          const keyOf = (row: Row): string =>
            JSON.stringify(keys.map((key) => row[key] ?? null));
          const expected = new Map<string, Map<string, number>>();
          for (const row of rows) {
            if (row.pv == null) continue;
            const cells = expected.get(keyOf(row)) ?? new Map<string, number>();
            expected.set(keyOf(row), cells);
            if (row.m == null) continue;
            cells.set(row.pv, (cells.get(row.pv) ?? 0) + row.m);
          }

          expect(result.rows.map(keyOf)).toEqual([...expected.keys()]);
          const first = result.rows[0];
          if (first !== undefined) {
            expect(Object.keys(first)).toEqual([
              ...keys,
              ...result.columns.map((column) => column.id),
            ]);
          }
          for (const row of result.rows) {
            const cells = expected.get(keyOf(row))!;
            for (const value of values) {
              expect(row[assertedCell(result, value)]).toBe(
                cells.get(value) ?? 0,
              );
            }
          }
        },
      ),
    );
  });

  it("keeps row keys in first-appearance order", () => {
    fc.assert(
      fc.property(fc.array(rowArb, { maxLength: 40 }), (rows) => {
        const result = pivotRows(rows, { pivot: "pv", value: "m" });
        const expected = [
          ...new Set(rows.filter((row) => row.pv != null).map(keyLabel)),
        ];

        expect(result.rows.map(rowKeyLabel)).toEqual(expected);
      }),
    );
  });

  it("orders generated columns by a duplicate-free, stable strict weak order", () => {
    fc.assert(
      fc.property(fc.array(rowArb, { maxLength: 40 }), (rows) => {
        const result = pivotRows(rows, { pivot: "pv", value: "m" });
        const values = result.columns.map((column) => column.title);

        expect(new Set(values).size).toBe(values.length);
        for (let index = 1; index < values.length; index += 1) {
          expect(
            compareCellValues(values[index - 1]!, values[index]!),
          ).toBeLessThanOrEqual(0);
        }
        expect([...values].sort(compareCellValues)).toEqual(values);
      }),
    );
  });
});
