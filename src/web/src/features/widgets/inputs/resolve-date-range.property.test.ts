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

/** A `today` anchor of any year. Days stop at 28 so every month is safe;
 * the year is set after construction because `new Date(99, …)` is 1999. */
const yearAnchor = fc
  .tuple(
    fc.integer({ min: 1, max: 9999 }),
    fc.integer({ min: 1, max: 12 }),
    fc.integer({ min: 1, max: 28 }),
  )
  .map(([year, month, day]) => {
    const anchor = new Date(2026, month - 1, day);
    anchor.setFullYear(year);
    return anchor;
  });

/** `YYYY-MM-DD` from local fields — the oracle form, four-digit years. */
function localIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${month}-${day}`;
}

/** Whether `value` names a real calendar day. The year is set after
 * construction because `Date.UTC(99, …)` is 1999 — the two-digit-year rule. */
function isRealDate(value: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return false;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(2000, month - 1, 1));
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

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

  it("resolves a real four-digit ISO date for any anchor year", () => {
    fc.assert(
      fc.property(yearAnchor, expression, (anchor, range) => {
        const resolved = resolveDateRange(range, anchor);
        for (const bound of [resolved?.start, resolved?.end]) {
          if (bound === undefined) continue;
          expect(bound).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(isRealDate(bound), bound).toBe(true);
        }
      }),
    );
  });

  it("anchors a relative window on the anchor's own calendar day", () => {
    fc.assert(
      fc.property(yearAnchor, (anchor) => {
        const firstOfMonth = new Date(anchor);
        firstOfMonth.setDate(1);
        expect(resolveDateRange("month to date", anchor)).toEqual({
          start: localIso(firstOfMonth),
          end: localIso(anchor),
        });
        const weekBack = new Date(anchor);
        weekBack.setDate(weekBack.getDate() - 6);
        expect(resolveDateRange("last 7 days", anchor)).toEqual({
          start: localIso(weekBack),
          end: localIso(anchor),
        });
      }),
    );
  });

  it("resolves boundary years past the two-digit-year rule", () => {
    for (const [range, expected] of [
      ["until 0099-12-31", { end: "0099-12-31" }],
      ["from 0000-02-29", { start: "0000-02-29" }],
      ["until 0100-12-31", { end: "0100-12-31" }],
    ] as const) {
      expect(resolveDateRange(range, today)).toEqual(expected);
      for (const bound of Object.values(expected)) {
        expect(isRealDate(bound), bound).toBe(true);
      }
    }
    expect(isRecognizedDateRange("until 0100-02-29")).toBe(false);
    expect(resolveDateRange("until 0100-02-29", today)).toBeUndefined();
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
