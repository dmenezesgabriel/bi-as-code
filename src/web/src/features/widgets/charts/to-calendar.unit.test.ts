import { describe, expect, it } from "vitest";
import { ColumnError } from "../value/types";
import { toCalendar } from "./to-calendar";

const SPEC = { date: "order_date", value: "orders" } as const;

describe("toCalendar", () => {
  it("emits one day per row, ascending, with the value kept", () => {
    const model = toCalendar(
      [
        { order_date: "2026-07-07", orders: 3 },
        { order_date: "2026-07-06", orders: 2 },
      ],
      SPEC,
    );
    expect(model.days).toEqual([
      { day: "2026-07-06", value: 2 },
      { day: "2026-07-07", value: 3 },
    ]);
  });

  it("reads a Date cell and its ISO string as the same day", () => {
    const fromDate = toCalendar(
      [{ order_date: new Date(Date.UTC(2026, 6, 6)), orders: 2 }],
      SPEC,
    );
    const fromString = toCalendar(
      [{ order_date: "2026-07-06", orders: 2 }],
      SPEC,
    );
    expect(fromDate.days).toEqual(fromString.days);
  });

  it("spans min/max over the kept values", () => {
    const model = toCalendar(
      [
        { order_date: "2026-07-06", orders: 2 },
        { order_date: "2026-07-07", orders: 9 },
        { order_date: "2026-07-08", orders: 4 },
      ],
      SPEC,
    );
    expect(model.min).toBe(2);
    expect(model.max).toBe(9);
  });

  it("splits the distinct years ascending", () => {
    const model = toCalendar(
      [
        { order_date: "2026-01-01", orders: 1 },
        { order_date: "2025-12-31", orders: 2 },
        { order_date: "2026-12-31", orders: 3 },
      ],
      SPEC,
    );
    expect(model.years).toEqual([2025, 2026]);
  });

  it("drops a row whose date is null or unusable", () => {
    const model = toCalendar(
      [
        { order_date: null, orders: 1 },
        { order_date: "not a date", orders: 2 },
        { order_date: new Date("nope"), orders: 3 },
        { order_date: "2026-07-06", orders: 4 },
      ],
      SPEC,
    );
    expect(model.days).toEqual([{ day: "2026-07-06", value: 4 }]);
  });

  it("drops a row whose value is null or not a number", () => {
    const model = toCalendar(
      [
        { order_date: "2026-07-06", orders: null },
        { order_date: "2026-07-07", orders: "many" },
        { order_date: "2026-07-08", orders: "" },
        { order_date: "2026-07-09", orders: true },
        { order_date: "2026-07-10", orders: "12" },
      ],
      SPEC,
    );
    expect(model.days).toEqual([{ day: "2026-07-10", value: 12 }]);
  });

  it("keeps the last row's value when the fence returns a day twice", () => {
    const model = toCalendar(
      [
        { order_date: "2026-07-06", orders: 2 },
        { order_date: "2026-07-06", orders: 7 },
      ],
      SPEC,
    );
    expect(model.days).toEqual([{ day: "2026-07-06", value: 7 }]);
    // The strip spans what is painted, not the overwritten row.
    expect(model.min).toBe(7);
    expect(model.max).toBe(7);
  });

  it("returns an empty model for no rows", () => {
    expect(toCalendar([], SPEC)).toEqual({
      years: [],
      days: [],
      min: 0,
      max: 0,
    });
  });

  it("returns an empty model when every row is unusable", () => {
    const model = toCalendar(
      [
        { order_date: null, orders: 1 },
        { order_date: "2026-07-06", orders: null },
      ],
      SPEC,
    );
    expect(model).toEqual({ years: [], days: [], min: 0, max: 0 });
  });

  it("names the missing column and the available ones", () => {
    const rows = [{ day: "2026-07-06", total: 2 }];
    expect(() => toCalendar(rows, SPEC)).toThrow(ColumnError);
    expect(() => toCalendar(rows, SPEC)).toThrow(
      'column "order_date" is not in the result — available: day, total',
    );
  });
});
