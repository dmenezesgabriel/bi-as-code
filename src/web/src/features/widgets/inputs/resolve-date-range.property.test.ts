import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  dateRangeClause,
  isRecognizedDateRange,
  resolveDateRange,
} from "./resolve-date-range";

/**
 * A range is a filter, and an inverted window matches nothing while looking
 * like a working filter — the module's own rule is "a typo'd URL param
 * contributes no predicate rather than a wrong one". So the two functions
 * must agree (unrecognised means no window), a window that exists is ordered,
 * every literal it resolves to is a real calendar date, and the clause it
 * publishes binds exactly as many params as it has `?` placeholders.
 */

const isoDate = fc
  .date({ noInvalidDate: true })
  .map((date) => date.toISOString().slice(0, 10));

const literal = fc.oneof(isoDate, fc.constantFrom("today", "yesterday"));

const expression = fc.oneof(
  fc.tuple(literal, literal).map(([a, b]) => `${a} to ${b}`),
  literal.map((a) => `from ${a}`),
  literal.map((a) => `until ${a}`),
  fc.constantFrom(
    "last 7 days",
    "last 30 days",
    "month to date",
    "all time",
    "last 1 day",
  ),
  fc.string({ maxLength: 24 }),
);

const today = new Date(2026, 11, 8);

describe("resolveDateRange invariants", () => {
  it("only ever resolves an ordered window", () => {
    fc.assert(
      fc.property(expression, (range) => {
        const resolved = resolveDateRange(range, today);
        if (resolved?.start !== undefined && resolved.end !== undefined) {
          expect(resolved.start <= resolved.end).toBe(true);
        }
      }),
    );
  });

  it("resolves only real calendar dates", () => {
    const isRealDate = (value: string) => {
      const [year, month, day] = value.split("-").map(Number);
      const date = new Date(Date.UTC(year!, month! - 1, day!));
      return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month! - 1 &&
        date.getUTCDate() === day
      );
    };
    fc.assert(
      fc.property(expression, (range) => {
        const resolved = resolveDateRange(range, today);
        for (const bound of [resolved?.start, resolved?.end]) {
          if (bound !== undefined) expect(isRealDate(bound)).toBe(true);
        }
      }),
    );
  });

  it("reports an unrecognised range as unrecognised and unbounded", () => {
    fc.assert(
      fc.property(expression, (range) => {
        if (isRecognizedDateRange(range)) return;
        expect(resolveDateRange(range, today)).toBeUndefined();
      }),
    );
  });

  it("rejects a reversed closed range rather than filtering everything out", () => {
    for (const range of [
      "2026-05-01 to 2026-01-01",
      "today to yesterday",
      "2026-01-02 to 2026-01-01",
    ]) {
      expect(isRecognizedDateRange(range)).toBe(false);
      expect(resolveDateRange(range, today)).toBeUndefined();
    }
  });
});

describe("dateRangeClause invariants", () => {
  it("binds one param per placeholder", () => {
    fc.assert(
      fc.property(expression, (value) => {
        const clause = dateRangeClause("orders_date", value, {
          source: {},
        } as never);
        if (clause.predicate === null) return;
        const placeholders = clause.predicate.sql.match(/\?/g)?.length ?? 0;
        expect(clause.predicate.params).toHaveLength(placeholders);
      }),
    );
  });
});
