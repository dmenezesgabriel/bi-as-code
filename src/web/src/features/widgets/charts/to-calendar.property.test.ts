import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { toRow } from "./property-rows.fixture";
import type { CalendarSpec } from "./types";
import { toCalendar } from "./to-calendar";

/**
 * The calendar projection's invariants, not one example: every kept day is a
 * real `YYYY-MM-DD` key, days are ascending and unique, the years are the
 * distinct day years, min/max span exactly what is painted, and projecting
 * the same rows twice gives the same model.
 */

const SPEC: CalendarSpec = { date: "order_date", value: "orders" };

/** A date cell the projection must accept, or one it must drop. */
const dateCellArb = fc.oneof(
  fc.date({
    min: new Date("2000-01-01T00:00:00Z"),
    max: new Date("2030-12-31T00:00:00Z"),
    noInvalidDate: true,
  }),
  fc.constantFrom(null, undefined, "junk", "not a date", "", "2026-7-6", 42),
);

/** A measure as a result row carries it, including the non-finite edges. */
const measureCellArb = fc.oneof(
  fc.integer({ min: -20, max: 20 }),
  fc.constantFrom(
    "12",
    "",
    "many",
    "1.5",
    true,
    false,
    null,
    undefined,
    Number.NaN,
    Infinity,
    -Infinity,
  ),
);

type CalendarRow = {
  readonly order_date: unknown;
  readonly orders: unknown;
};

const calendarRowArb: fc.Arbitrary<CalendarRow> = fc.record({
  order_date: dateCellArb,
  orders: measureCellArb,
});

/**
 * The day a generated row should contribute, spelled out independently of
 * the module under test: a `Date` read on the UTC clock, and anything else
 * that is not one of the junk cells contributes nothing.
 */
function expectedDay(cell: unknown): string | undefined {
  return cell instanceof Date ? cell.toISOString().slice(0, 10) : undefined;
}

/** The value a generated row should contribute, by the documented rule. */
function expectedValue(cell: unknown): number | undefined {
  if (typeof cell === "number") {
    return Number.isFinite(cell) ? cell : undefined;
  }
  if (typeof cell === "string" && cell.trim() !== "") {
    const n = Number(cell);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** The model the rows should produce, last row of a day winning. */
function expectedModel(rows: readonly CalendarRow[]) {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const day = expectedDay(row.order_date);
    const value = expectedValue(row.orders);
    if (day === undefined || value === undefined) continue;
    byDay.set(day, value);
  }
  const days = [...byDay.keys()].sort().map((day) => ({
    day,
    value: byDay.get(day)!,
  }));
  const years = [
    ...new Set(days.map((entry) => Number(entry.day.slice(0, 4)))),
  ].sort((a, b) => a - b);
  const values = days.map((entry) => entry.value);
  return {
    years,
    days,
    min: values.length === 0 ? 0 : Math.min(...values),
    max: values.length === 0 ? 0 : Math.max(...values),
  };
}

describe("toCalendar invariants", () => {
  it("emits only real ascending unique days, with the years they imply", () => {
    fc.assert(
      fc.property(fc.array(calendarRowArb), (rows) => {
        // Act
        const model = toCalendar(rows.map(toRow), SPEC);

        // Assert
        expect(model.days.length).toBeLessThanOrEqual(rows.length);
        for (const [index, { day }] of model.days.entries()) {
          expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          const parsed = new Date(`${day}T00:00:00Z`);
          expect(Number.isNaN(parsed.getTime())).toBe(false);
          expect(parsed.toISOString().slice(0, 10)).toBe(day);
          if (index > 0) {
            expect(day > model.days[index - 1]!.day).toBe(true);
          }
        }
        expect(model.years).toEqual(
          [
            ...new Set(
              model.days.map((entry) => Number(entry.day.slice(0, 4))),
            ),
          ].sort((a, b) => a - b),
        );
      }),
    );
  });

  it("keeps exactly the usable rows, last row of a day winning", () => {
    fc.assert(
      fc.property(fc.array(calendarRowArb), (rows) => {
        // Act
        const model = toCalendar(rows.map(toRow), SPEC);

        // Assert
        expect(model).toEqual(expectedModel(rows));
      }),
    );
  });

  it("never spans a value it does not paint", () => {
    fc.assert(
      fc.property(fc.array(calendarRowArb), (rows) => {
        // Act
        const model = toCalendar(rows.map(toRow), SPEC);
        const values = model.days.map((entry) => entry.value);

        // Assert
        if (values.length === 0) {
          expect([model.min, model.max]).toEqual([0, 0]);
          return;
        }
        expect(model.min).toBe(Math.min(...values));
        expect(model.max).toBe(Math.max(...values));
      }),
    );
  });

  it("gives the same model for the same rows", () => {
    fc.assert(
      fc.property(fc.array(calendarRowArb), (rows) => {
        // Act
        const once = toCalendar(rows.map(toRow), SPEC);
        const twice = toCalendar(rows.map(toRow), SPEC);

        // Assert
        expect(twice).toEqual(once);
      }),
    );
  });
});
