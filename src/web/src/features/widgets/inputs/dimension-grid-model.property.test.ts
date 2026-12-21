import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { identifier } from "../../data/sql-identifier";
import type { InterpolatedQuery } from "../../pages/interpolate";
import {
  describeDimensionGrid,
  deserializeDimensionGrid,
  dimensionGridBars,
  dimensionGridClauses,
  dimensionGridColumns,
  dimensionGridQuery,
  dimensionGridValueFor,
  EMPTY_DIMENSION_GRID,
  normalizeDimensionGrid,
  serializeDimensionGrid,
  toggleDimensionGridValue,
} from "./dimension-grid-model";

/** Keys the model refuses wherever they appear — the object's own machinery, never a column. */
const UNSAFE_KEYS = ["__proto__", "constructor", "prototype"];

/** A URL key may be any text the address bar can carry — but never the object's prototype. */
const dimensionName = fc
  .string({ minLength: 1 })
  .filter((name) => !UNSAFE_KEYS.includes(name));

/** Anything a URL can put in a pick slot, blanks and SQL text included. */
const rawPicks = fc.array(fc.string(), { maxLength: 4 });

/** A pick as the model holds one: never blank. */
const pick = fc.string({ minLength: 1 }).filter((text) => text.trim() !== "");

/** A value as a URL may carry it, hostile keys, blanks and empty columns included. */
const gridValue = fc
  .array(fc.tuple(dimensionName, rawPicks), { maxLength: 3 })
  .map((entries) => Object.fromEntries(entries));

/** A value as the model holds one: every column picked, every pick non-blank and distinct. */
const heldValue = fc
  .array(fc.tuple(dimensionName, fc.uniqueArray(pick, { minLength: 1 })), {
    maxLength: 3,
  })
  .map((entries) => Object.fromEntries(entries));

const detected = fc.array(dimensionName, { maxLength: 3 });

describe("dimension grid value invariants", () => {
  it("survives a round trip through the URL param", () => {
    fc.assert(
      fc.property(gridValue, detected, (value, dimensions) => {
        const normalized = normalizeDimensionGrid(value, dimensions);
        const restored = deserializeDimensionGrid(
          serializeDimensionGrid(normalized) ?? "{}",
        );

        expect(restored ?? EMPTY_DIMENSION_GRID).toEqual(normalized);
      }),
    );
  });

  it("normalizes to the same value twice", () => {
    fc.assert(
      fc.property(gridValue, detected, (value, dimensions) => {
        const once = normalizeDimensionGrid(value, dimensions);

        expect(normalizeDimensionGrid(once, dimensions)).toEqual(once);
      }),
    );
  });

  it("never keeps a dimension the grid did not detect", () => {
    fc.assert(
      fc.property(gridValue, detected, (value, dimensions) => {
        const normalized = normalizeDimensionGrid(value, dimensions);

        expect(
          Object.keys(normalized).every((key) => dimensions.includes(key)),
        ).toBe(true);
      }),
    );
  });

  it("toggles a pick back to the value it started from", () => {
    const valueWithoutPick = fc
      .tuple(heldValue, dimensionName, pick)
      .filter(
        ([value, dimension, chosen]) =>
          !dimensionGridValueFor(value, dimension).includes(chosen),
      );

    fc.assert(
      fc.property(valueWithoutPick, ([value, dimension, chosen]) => {
        const toggled = toggleDimensionGridValue(
          value,
          dimension,
          chosen,
          true,
        );

        expect(
          toggleDimensionGridValue(toggled, dimension, chosen, true),
        ).toEqual(value);
      }),
    );
  });
});

describe("dimension grid clause invariants", () => {
  it("publishes one clause per picked dimension, in the detected order", () => {
    fc.assert(
      fc.property(gridValue, detected, (value, dimensions) => {
        const normalized = normalizeDimensionGrid(value, dimensions);
        const clauses = dimensionGridClauses(normalized, {
          sourceFor: (dimension) => ({ dimension }),
        });

        expect(clauses.map((clause) => clause.fields[0])).toEqual(
          dimensions.filter((dimension) =>
            Object.hasOwn(normalized, dimension),
          ),
        );
      }),
    );
  });

  it("keeps every pick in the params, and nothing but holes in the SQL", () => {
    fc.assert(
      fc.property(gridValue, detected, (value, dimensions) => {
        const normalized = normalizeDimensionGrid(value, dimensions);

        for (const clause of dimensionGridClauses(normalized, {
          sourceFor: (dimension) => ({ dimension }),
        })) {
          const dimension = clause.fields[0]!;
          const held = normalized[dimension]!;
          expect(clause.predicate).toEqual({
            sql: `${identifier(dimension)} IN (${held.map(() => "?").join(", ")})`,
            params: [...held],
          });
        }
      }),
    );
  });
});

describe("dimension grid query invariants", () => {
  const BLOCK: InterpolatedQuery = {
    sql: "select region, amount from orders where week = ?",
    params: ["block"],
    errors: [],
  };

  it("binds one arg per hole, block params first, picks last", () => {
    fc.assert(
      fc.property(
        fc.array(pick, { maxLength: 4 }),
        fc.boolean(),
        (selected, filtered) => {
          const predicate = filtered
            ? { sql: "channel = ?", params: ["Direct"] }
            : undefined;
          const query = dimensionGridQuery({
            block: BLOCK,
            dimension: "region",
            metric: "count(*)",
            limit: 10,
            predicate,
            selected,
          });

          expect(query.sql.split("?").length - 1).toBe(query.params.length);
          expect(query.params).toEqual([
            ...BLOCK.params,
            ...(predicate?.params ?? []),
            ...selected,
          ]);
        },
      ),
    );
  });

  it("wraps the fence's own SQL unchanged", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), (sql) => {
        const query = dimensionGridQuery({
          block: { sql, params: [], errors: [] },
          dimension: "region",
          metric: "count(*)",
          limit: 10,
        });

        expect(query.sql).toContain(`from (${sql})`);
      }),
    );
  });
});

describe("dimension grid columns", () => {
  /** A result row whose columns are a record of text, number and date cells. */
  const resultRow = fc
    .array(
      fc.tuple(
        fc
          .string({ minLength: 1 })
          .filter((name) => !UNSAFE_KEYS.includes(name)),
        fc.oneof(
          fc.string({ minLength: 1 }).map((text) => ({ text })),
          fc.integer().map((number) => ({ number })),
          fc.date().map((date) => ({ date })),
        ),
      ),
      { maxLength: 8 },
    )
    .map((entries) => {
      const row: Record<string, unknown> = {};
      for (const [name, cell] of entries) row[name] = cellValue(cell);
      return row;
    });

  /** One cell's value, from the tag the generator paired it with. */
  function cellValue(
    cell: { text: string } | { number: number } | { date: Date },
  ): unknown {
    if ("text" in cell) return cell.text;
    if ("number" in cell) return cell.number;
    return cell.date;
  }

  it("detects only text columns the rows hold, at most five", () => {
    fc.assert(
      fc.property(resultRow, (row) => {
        const columns = dimensionGridColumns([row]);

        expect(columns.length).toBeLessThanOrEqual(5);
        for (const column of columns) {
          expect(typeof row[column]).toBe("string");
        }
        expect(new Set(columns).size).toBe(columns.length);
      }),
    );
  });

  it("returns the authored list unchanged when it names every dimension once", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc
            .string({ minLength: 1 })
            .filter(
              (name) => name.trim() !== "" && !UNSAFE_KEYS.includes(name),
            ),
          { minLength: 1, maxLength: 4 },
        ),
        resultRow,
        (authored, row) => {
          expect(dimensionGridColumns([row], authored)).toEqual(authored);
        },
      ),
    );
  });
});

describe("dimension grid bars", () => {
  /** One column's answered rows: a value the grid can offer, and a measure. */
  const measuredRow = fc.record({
    dimension_value: fc
      .string({ minLength: 1 })
      .filter((text) => text.trim() !== ""),
    metric_value: fc.double({ noNaN: true, noDefaultInfinity: true }),
  });

  it("keeps every share inside the bar, and the top value's at one", () => {
    fc.assert(
      fc.property(fc.array(measuredRow, { minLength: 1 }), (rows) => {
        const bars = dimensionGridBars(rows);
        const top = Math.max(...bars.map((bar) => bar.metric));

        expect(bars).toHaveLength(rows.length);
        for (const bar of bars) expect(bar.share).toBeGreaterThanOrEqual(0);
        for (const bar of bars) expect(bar.share).toBeLessThanOrEqual(1);
        if (top > 0) {
          expect(bars.filter((bar) => bar.metric === top)[0]!.share).toBe(1);
        } else {
          for (const bar of bars) expect(bar.share).toBe(0);
        }
      }),
    );
  });

  it("never lets a bigger measure draw a shorter bar", () => {
    fc.assert(
      fc.property(
        fc.array(measuredRow, { minLength: 2, maxLength: 6 }),
        (rows) => {
          const bars = dimensionGridBars(rows);
          for (const left of bars) {
            for (const right of bars) {
              if (left.metric > right.metric) {
                expect(left.share).toBeGreaterThanOrEqual(right.share);
              }
            }
          }
        },
      ),
    );
  });
});

describe("describeDimensionGrid", () => {
  /** A plain column name: the chip is prose, and a `;` would read as another entry. */
  const plainName = fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/);

  /** A pick that reads as a word too, so the `;` between entries is unambiguous. */
  const plainPick = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,6}$/);

  /** A held value whose names and picks read as words, as a page's columns and values do. */
  const plainValue = fc
    .array(fc.tuple(plainName, fc.uniqueArray(plainPick, { minLength: 1 })), {
      maxLength: 3,
    })
    .map((entries) => Object.fromEntries(entries));

  it("names each picked dimension once, with its own order kept", () => {
    fc.assert(
      fc.property(plainValue, (value) => {
        const text = describeDimensionGrid(value, (column) => column);

        for (const [dimension, picks] of Object.entries(value)) {
          expect(text).toContain(`${dimension} is ${picks.join(", ")}`);
        }
        expect(text.split("; ").filter((part) => part !== "")).toHaveLength(
          Object.keys(value).length,
        );
      }),
    );
  });
});
