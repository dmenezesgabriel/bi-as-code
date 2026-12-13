import { describe, expect, it } from "vitest";
import { calendarDay } from "./calendar-day";

describe("calendarDay", () => {
  it("reads a Date on the UTC clock", () => {
    expect(calendarDay(new Date(Date.UTC(2026, 6, 6)))).toBe("2026-07-06");
  });

  it("keeps the written day at the last millisecond of a Date", () => {
    const lastMs = new Date(Date.UTC(2026, 6, 6, 23, 59, 59, 999));
    expect(calendarDay(lastMs)).toBe("2026-07-06");
  });

  it("pads a month and a day below ten", () => {
    expect(calendarDay(new Date(Date.UTC(2026, 0, 5)))).toBe("2026-01-05");
  });

  it("takes the day prefix of an ISO day string", () => {
    expect(calendarDay("2026-07-06")).toBe("2026-07-06");
    expect(calendarDay("2026-07-06T23:30:00Z")).toBe("2026-07-06");
  });

  it("rejects a string that is not a real calendar day", () => {
    expect(calendarDay("2026-02-30")).toBeUndefined();
    expect(calendarDay("2026-13-01")).toBeUndefined();
    expect(calendarDay("2026-00-10")).toBeUndefined();
    expect(calendarDay("not a date")).toBeUndefined();
    expect(calendarDay("2026-7-6")).toBeUndefined();
    expect(calendarDay("")).toBeUndefined();
  });

  it("rejects an invalid Date", () => {
    expect(calendarDay(new Date("nope"))).toBeUndefined();
  });

  it("rejects a value that is not a date at all", () => {
    expect(calendarDay(null)).toBeUndefined();
    expect(calendarDay(undefined)).toBeUndefined();
    expect(calendarDay(20260706)).toBeUndefined();
    expect(calendarDay(true)).toBeUndefined();
    expect(calendarDay({ date: "2026-07-06" })).toBeUndefined();
  });
});
