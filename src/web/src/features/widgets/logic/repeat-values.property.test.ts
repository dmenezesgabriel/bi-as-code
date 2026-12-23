import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatFilterValue } from "../../filters/filter-display";
import { holdsFilterValue } from "../../filters/filter-value";
import {
  compareRepeatValues,
  filterIterations,
  iterationKey,
  iterationValues,
  repeatTitle,
} from "./repeat-values";

/**
 * The cells a duckdb-wasm row carries: `castBigIntToDouble` and
 * `castTimestampToDate` leave numbers and `Date`s
 * (`src/web/src/features/data/duckdb-query-casts.ts`), and a nullish cell is
 * a NULL. The cast never yields an invalid `Date`, so the domain has none.
 */
const cellArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.string({ maxLength: 8 }),
  fc.integer({ min: -1000, max: 1000 }),
  fc.double({
    min: -1e6,
    max: 1e6,
    noNaN: true,
    noDefaultInfinity: true,
  }),
  fc.boolean(),
  fc.date({
    min: new Date("1970-01-01"),
    max: new Date("2100-01-01"),
    noInvalidDate: true,
  }),
  fc.constant(null),
  fc.constant(undefined),
);

const cellsArb = fc.array(cellArb, { maxLength: 12 });

/** Every value a page filter can hold: a lone pick, or the list a multi pick writes. */
const heldArb: fc.Arbitrary<unknown> = fc.oneof(
  cellArb,
  fc.array(cellArb, { maxLength: 8 }),
);

/** Two cells are one iteration exactly when they are the same value. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date)
    return Object.is(a.getTime(), b.getTime());
  return typeof a === typeof b && String(a) === String(b);
}

describe("repeat value invariants", () => {
  it("orders and dedupes the same way however the cells arrive", () => {
    fc.assert(
      fc.property(cellsArb, cellsArb, (cells, extra) => {
        const written = [...cells, ...extra];
        // One iteration key is one iteration whatever representative wrote it
        // (`-0` and `0` print and bind alike), so the promise is the key order.
        const keys = (list: readonly unknown[]): string[] =>
          iterationValues(list).map(iterationKey);

        expect(keys([...written].reverse())).toEqual(keys(written));
        expect(keys([...written, ...written])).toEqual(keys(written));
      }),
    );
  });

  it("never yields a nullish iteration, and every iteration came from a cell", () => {
    fc.assert(
      fc.property(cellsArb, (cells) => {
        const values = iterationValues(cells);

        expect(values).not.toContain(null);
        expect(values).not.toContain(undefined);
        for (const value of values) {
          expect(
            cells.some(
              (cell) => cell != null && String(cell) === String(value),
            ),
          ).toBe(true);
        }
      }),
    );
  });

  it("is strictly ordered by its comparator, one iteration per value", () => {
    fc.assert(
      fc.property(cellsArb, (cells) => {
        const values = iterationValues(cells);

        for (let index = 1; index < values.length; index += 1) {
          expect(
            compareRepeatValues(values[index - 1], values[index]),
          ).toBeLessThan(0);
        }
        values.forEach((value, index) => {
          values.slice(0, index).forEach((earlier) => {
            expect(sameValue(earlier, value)).toBe(false);
          });
        });
      }),
    );
  });

  it("compares reflexively and antisymmetrically, tying only on the same value", () => {
    fc.assert(
      fc.property(cellArb, cellArb, (a, b) => {
        expect(compareRepeatValues(a, a)).toBe(0);
        expect(
          Math.sign(compareRepeatValues(a, b)) +
            Math.sign(compareRepeatValues(b, a)),
        ).toBe(0);
        expect(compareRepeatValues(a, b) === 0).toBe(sameValue(a, b));
      }),
    );
  });

  it("is transitive", () => {
    fc.assert(
      fc.property(cellArb, cellArb, cellArb, (a, b, c) => {
        fc.pre(
          compareRepeatValues(a, b) <= 0 && compareRepeatValues(b, c) <= 0,
        );

        expect(compareRepeatValues(a, c)).toBeLessThanOrEqual(0);
      }),
    );
  });

  it("gives two cells one iteration key exactly when they are the same value", () => {
    fc.assert(
      fc.property(cellArb, cellArb, (a, b) => {
        expect(iterationKey(a) === iterationKey(b)).toBe(sameValue(a, b));
      }),
    );
  });

  it("writes the value's display form into every token slot", () => {
    fc.assert(
      fc.property(cellArb, fc.string({ maxLength: 8 }), (value, text) => {
        fc.pre(value != null && !text.includes("{value}"));

        const displayed = formatFilterValue(value);

        expect(repeatTitle(`${text}{value}·{value}`, value)).toBe(
          `${text}${displayed}·${displayed}`,
        );
      }),
    );
  });
});

describe("filter iteration invariants", () => {
  it("loses no picked value and invents none", () => {
    fc.assert(
      fc.property(fc.array(cellArb, { maxLength: 8 }), (picks) => {
        const present = picks.filter((pick) => pick != null);
        const values = filterIterations(picks);

        for (const value of values) {
          expect(present.some((pick) => sameValue(pick, value))).toBe(true);
        }
        for (const pick of present) {
          expect(values.some((value) => sameValue(pick, value))).toBe(true);
        }
      }),
    );
  });

  it("yields only values the filter holds, none of them nullish", () => {
    fc.assert(
      fc.property(heldArb, (held) => {
        const picks = Array.isArray(held) ? held : [held];

        for (const value of filterIterations(held)) {
          expect(value).not.toBeNull();
          expect(value).not.toBeUndefined();
          expect(
            picks.some((pick) => pick != null && sameValue(pick, value)),
          ).toBe(true);
        }
      }),
    );
  });

  it("reads a list the same way however the picks are ordered or repeated", () => {
    fc.assert(
      fc.property(fc.array(cellArb, { maxLength: 8 }), (picks) => {
        const keys = (list: readonly unknown[]): string[] =>
          filterIterations(list).map(iterationKey);

        expect(keys([...picks].reverse())).toEqual(keys(picks));
        expect(keys([...picks, ...picks])).toEqual(keys(picks));
      }),
    );
  });

  it("reads a lone pick as that one value, or as nothing when it is cleared", () => {
    fc.assert(
      fc.property(cellArb, (pick) => {
        expect(filterIterations(pick)).toEqual(
          holdsFilterValue(pick) ? [pick] : [],
        );
      }),
    );
  });
});
