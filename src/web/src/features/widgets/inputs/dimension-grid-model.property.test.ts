import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { identifier } from "../../data/sql-identifier";
import type { InterpolatedQuery } from "../../pages/interpolate";
import {
  deserializeDimensionGrid,
  dimensionGridClauses,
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
