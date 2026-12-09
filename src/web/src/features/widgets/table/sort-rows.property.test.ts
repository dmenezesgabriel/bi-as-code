import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Row } from "../../data/types";
import { nextSort, sortRows } from "./sort-rows";
import type { Sort } from "./types";

/**
 * Two invariants of the header live here. The three-state cycle is what a
 * reader clicks through. The ordering is what the comparator owes the table:
 * sorting is a total preorder over whatever a column holds — finite and
 * non-finite numbers, valid and invalid dates, strings, booleans, null — so
 * any permutation of the same cells sorts to the same sequence, ties keep
 * their input order, and nullish cells stay last whichever direction is
 * chosen. The generator mixes every type on purpose; a comparator that is
 * merely "usually right" fails the permutation property first.
 */

const COLUMNS = ["region", "orders", "revenue"] as const;

const click = (current: Sort | null, column: string): Sort | null =>
  nextSort(current, column);

describe("nextSort invariants", () => {
  it("starts a different column at descending", () => {
    fc.assert(
      fc.property(
        fc.option(
          fc.record({
            column: fc.constantFrom(...COLUMNS),
            direction: fc.constantFrom("asc" as const, "desc" as const),
          }),
          { nil: null },
        ),
        fc.constantFrom(...COLUMNS),
        (current, column) => {
          const next = click(current, column);
          if (current === null || current.column !== column) {
            expect(next).toEqual({ column, direction: "desc" });
          }
        },
      ),
    );
  });

  it("cycles desc → asc → none on repeated clicks of one column", () => {
    fc.assert(
      fc.property(fc.constantFrom(...COLUMNS), (column) => {
        const first = click(null, column);
        expect(first).toEqual({ column, direction: "desc" });
        const second = click(first, column);
        expect(second).toEqual({ column, direction: "asc" });
        expect(click(second, column)).toBeNull();
      }),
    );
  });

  it("never returns a direction outside desc, asc, none", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...COLUMNS), { maxLength: 12 }),
        (clicks) => {
          let state: Sort | null = null;
          for (const column of clicks) {
            state = click(state, column);
            if (state !== null) {
              expect(["asc", "desc"]).toContain(state.direction);
            }
          }
        },
      ),
    );
  });
});

// Every type a DuckDB cell can arrive as, plus the two non-finite forms the
// comparator used to leak into its result.
const cell = fc.oneof(
  fc.double({ noNaN: false, noDefaultInfinity: false }),
  fc.integer(),
  fc.date(),
  fc.constant(new Date(Number.NaN)),
  fc.string(),
  fc.boolean(),
  fc.constantFrom(null, undefined),
);

const rowsOf = (values: readonly unknown[]): Row[] =>
  values.map((v) => ({ v }));

const label = (value: unknown): string => {
  // `null` and `undefined` are one nullish rank that ties, so a permutation
  // may order them either way without changing what the table shows.
  if (value == null) return "nullish";
  if (typeof value === "number") return `number:${value}`;
  if (value instanceof Date) return `date:${value.getTime()}`;
  return `${typeof value}:${String(value)}`;
};

const labels = (values: readonly unknown[]) => values.map(label);

const valuesOf = (rows: readonly Row[]): unknown[] => rows.map((row) => row.v);

const ASC: Sort = { column: "v", direction: "asc" };

describe("sortRows ordering invariants", () => {
  it("sorts any permutation of the same cells to the same sequence", () => {
    fc.assert(
      fc.property(fc.array(cell, { maxLength: 8 }), (cells) => {
        const expected = labels(valuesOf(sortRows(rowsOf(cells), ASC)));
        fc.assert(
          fc.property(
            fc.shuffledSubarray(cells, { minLength: cells.length }),
            (shuffled) => {
              expect(labels(valuesOf(sortRows(rowsOf(shuffled), ASC)))).toEqual(
                expected,
              );
            },
          ),
          { numRuns: 20 },
        );
      }),
    );
  });

  it("never leaves a nullish cell before a non-null one, either direction", () => {
    for (const direction of ["asc", "desc"] as const) {
      fc.assert(
        fc.property(fc.array(cell, { maxLength: 10 }), (cells) => {
          const sorted = valuesOf(
            sortRows(rowsOf(cells), { column: "v", direction }),
          );
          const firstNull = sorted.findIndex((value) => value == null);
          if (firstNull === -1) return;
          expect(sorted.slice(firstNull).every((value) => value == null)).toBe(
            true,
          );
        }),
      );
    }
  });

  it("orders numbers numerically, with NaN last", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.integer({ min: -1000, max: 1000 }),
            fc.constantFrom(Number.NaN, Infinity, -Infinity),
          ),
          { minLength: 2, maxLength: 10 },
        ),
        (numbers) => {
          const sorted = valuesOf(sortRows(rowsOf(numbers), ASC)) as number[];
          const ordered = sorted.filter((n) => !Number.isNaN(n));
          expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
          const firstNaN = sorted.findIndex((n) => Number.isNaN(n));
          if (firstNaN !== -1) {
            expect(sorted.slice(firstNaN).every((n) => Number.isNaN(n))).toBe(
              true,
            );
          }
        },
      ),
    );
  });

  it("orders dates chronologically with invalid dates last", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.date(), fc.constant(new Date(Number.NaN))), {
          minLength: 2,
          maxLength: 8,
        }),
        (dates) => {
          const sorted = valuesOf(sortRows(rowsOf(dates), ASC)) as Date[];
          const valid = sorted.filter((date) => !Number.isNaN(date.getTime()));
          expect(valid.map((date) => date.getTime())).toEqual(
            [...valid]
              .sort((a, b) => a.getTime() - b.getTime())
              .map((d) => d.getTime()),
          );
          const firstInvalid = sorted.findIndex((date) =>
            Number.isNaN(date.getTime()),
          );
          if (firstInvalid !== -1) {
            expect(
              sorted
                .slice(firstInvalid)
                .every((date) => Number.isNaN(date.getTime())),
            ).toBe(true);
          }
        },
      ),
    );
  });

  it("keeps equal cells in their input order", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("a", "b", "c"), {
          minLength: 2,
          maxLength: 12,
        }),
        (values) => {
          const rows = values.map((v, tag) => ({ v, tag }));
          const sorted = sortRows(rows, ASC);
          for (let index = 1; index < sorted.length; index += 1) {
            const previous = sorted[index - 1]!;
            const current = sorted[index]!;
            if (previous.v === current.v) {
              expect(Number(current.tag)).toBeGreaterThan(Number(previous.tag));
            }
          }
        },
      ),
    );
  });

  it("is idempotent", () => {
    fc.assert(
      fc.property(fc.array(cell, { maxLength: 10 }), (cells) => {
        const once = sortRows(rowsOf(cells), ASC);
        expect(labels(valuesOf(sortRows(once, ASC)))).toEqual(
          labels(valuesOf(once)),
        );
      }),
    );
  });
});
