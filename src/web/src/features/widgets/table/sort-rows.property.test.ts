import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { nextSort } from "./sort-rows";
import type { Sort } from "./types";

/**
 * The header's three-state cycle is the one part of the table that survives
 * every sort refactor, so its invariants are asserted before the comparator's:
 * a new column starts at descending, the same column descends → ascends →
 * clears, and no sequence of clicks can leave the direction outside the trio.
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
