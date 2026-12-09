import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { clauseNone, clausePoint } from "../crossfilter/clause";
import type { QueryClient } from "../crossfilter/types";
import { describeClause, formatFilterValue } from "./filter-display";

const OPTIONS = { source: {}, clients: new Set<QueryClient>() };

describe("filter display invariants", () => {
  it("lists an array's members in order whatever their contents", () => {
    fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1 })), (values) => {
        expect(formatFilterValue(values)).toBe(values.join(", "));
      }),
    );
  });

  it("names a point clause with its field and value", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter((field) => field.trim() !== ""),
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        (field, value) => {
          const text = describeClause(clausePoint(field, value, OPTIONS));
          expect(text).toContain(field);
          expect(text).toContain(formatFilterValue(value));
        },
      ),
    );
  });

  it("names nothing for a clause with no predicate", () => {
    expect(describeClause(clauseNone(OPTIONS.source))).toBe("");
  });
});
