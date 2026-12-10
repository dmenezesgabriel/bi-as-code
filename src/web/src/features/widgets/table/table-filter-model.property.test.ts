import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Row } from "../../data/types";
import {
  conditionPredicate,
  deserializeTableFilter,
  distinctValues,
  normalizeTableFilter,
  reconcileTableFilter,
  serializeTableFilter,
  type ColumnCondition,
  type TableFilterState,
} from "./table-filter-model";

/**
 * The model's invariants, not one example: a URL round-trips every state a
 * selector can produce, arbitrary text never throws, a predicate's params
 * always fill its holes, distinct values partition the non-null rows, and
 * normalization and reconciliation are idempotent and never invent a
 * condition. The generators mix the three kinds and both open and closed
 * ranges so a codec or predicate that only handles the happy shape fails
 * here first.
 */

const source = {};

/** Code-unit order, matching the model's list order. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

const DATES = [
  "2026-01-01",
  "2026-02-01",
  "2026-03-01",
  "2026-04-01",
  "2026-12-31",
] as const;

const textCondition = fc.record({
  column: fc.constantFrom("region", "channel"),
  kind: fc.constant("text" as const),
  values: fc.uniqueArray(fc.string({ minLength: 1, maxLength: 8 }), {
    minLength: 1,
    maxLength: 4,
  }),
});

const numberCondition = fc.oneof(
  fc
    .tuple(
      fc.integer({ min: -1000, max: 1000 }),
      fc.integer({ min: -1000, max: 1000 }),
    )
    .map(([a, b]) => ({
      column: "amount",
      kind: "number" as const,
      min: Math.min(a, b),
      max: Math.max(a, b),
    })),
  fc
    .integer({ min: -1000, max: 1000 })
    .map((min) => ({ column: "amount", kind: "number" as const, min })),
  fc
    .integer({ min: -1000, max: 1000 })
    .map((max) => ({ column: "amount", kind: "number" as const, max })),
);

const dateCondition = fc.oneof(
  fc
    .tuple(fc.constantFrom(...DATES), fc.constantFrom(...DATES))
    .map(([a, b]) => ({
      column: "ordered",
      kind: "date" as const,
      from: a < b ? a : b,
      to: a < b ? b : a,
    })),
  fc
    .constantFrom(...DATES)
    .map((from) => ({ column: "ordered", kind: "date" as const, from })),
  fc
    .constantFrom(...DATES)
    .map((to) => ({ column: "ordered", kind: "date" as const, to })),
);

const condition: fc.Arbitrary<ColumnCondition> = fc.oneof(
  textCondition,
  numberCondition,
  dateCondition,
);

const state: fc.Arbitrary<TableFilterState> = fc
  .uniqueArray(condition, {
    selector: (entry) => entry.column,
    minLength: 1,
    maxLength: 3,
  })
  .map((conditions) => ({ conditions }));

const rows: fc.Arbitrary<readonly Row[]> = fc.array(
  fc.record({
    region: fc.option(fc.string({ maxLength: 6 }), { nil: null }),
    amount: fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: null }),
    ordered: fc.option(fc.constantFrom(...DATES), { nil: null }),
    active: fc.option(fc.boolean(), { nil: null }),
  }),
  { maxLength: 20 },
);

describe("table filter codec invariants", () => {
  it("round-trips every state a selector can produce", () => {
    fc.assert(
      fc.property(state, (value) => {
        const serialized = serializeTableFilter(value);
        expect(serialized).toBeDefined();
        expect(deserializeTableFilter(serialized!)).toEqual(
          normalizeTableFilter(value),
        );
      }),
    );
  });

  it("never throws on arbitrary URL text and always returns a normalized state", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.constantFrom(
            "{}",
            "null",
            "[]",
            '{"conditions":[]}',
            '{"conditions":[{}]}',
            '{"conditions":[{"column":"region","kind":"text","values":[]}]}',
            '{"conditions":[{"column":"amount","kind":"number","min":45,"max":40}]}',
          ),
        ),
        (raw) => {
          const parsed = deserializeTableFilter(raw);
          if (parsed !== undefined) {
            expect(parsed).toEqual(normalizeTableFilter(parsed));
          }
        },
      ),
    );
  });
});

describe("predicate invariants", () => {
  it("binds one parameter per SQL hole", () => {
    fc.assert(
      fc.property(condition, (value) => {
        const predicate = conditionPredicate(value, { source });
        if (predicate === undefined) return;
        const holes = predicate.sql.match(/\?/g)?.length ?? 0;
        expect(predicate.params).toHaveLength(holes);
        expect(predicate.sql.startsWith('"')).toBe(true);
      }),
    );
  });
});

describe("distinct value invariants", () => {
  it("partitions the non-null rows into unique, sorted values", () => {
    fc.assert(
      fc.property(rows, (value) => {
        const values = distinctValues(value, "region");
        const nonNull = value.filter((row) => row.region != null).length;
        expect(values.reduce((total, entry) => total + entry.count, 0)).toBe(
          nonNull,
        );
        const texts = values.map((entry) => entry.value);
        expect(new Set(texts).size).toBe(texts.length);
        expect(texts).toEqual([...texts].sort(compareText));
      }),
    );
  });
});

describe("normalization invariants", () => {
  it("is idempotent", () => {
    fc.assert(
      fc.property(state, (value) => {
        const once = normalizeTableFilter(value);
        expect(normalizeTableFilter(once)).toEqual(once);
      }),
    );
  });

  it("reconciliation never adds a condition and is idempotent", () => {
    fc.assert(
      fc.property(state, rows, (value, resultRows) => {
        const reconciled = reconcileTableFilter(value, resultRows);
        expect(reconciled.conditions.length).toBeLessThanOrEqual(
          normalizeTableFilter(value).conditions.length,
        );
        expect(reconcileTableFilter(reconciled, resultRows)).toEqual(
          reconciled,
        );
      }),
    );
  });
});
