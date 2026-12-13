import type { Row } from "../../data/types";
import { calendarDay } from "./calendar-day";
import { assertColumns, toY } from "./to-series";
import type { CalendarModel, CalendarSpec } from "./types";

/**
 * Projects result rows into a calendar model — one `YYYY-MM-DD` day per
 * observed row, the years those days fall in, and the value span. `date`
 * and `value` name result columns; a miss throws `ColumnError` naming it
 * and listing the available ones. A row drops when its `date` is not a real
 * calendar day (no cell position) or its `value` is null or non-numeric (no
 * shade) — an unobserved day stays blank. A day the fence returns twice
 * keeps its last row, so the colour strip spans what is painted rather than
 * a value that never draws.
 *
 * @example
 * toCalendar(rows, { date: "order_date", value: "orders" })
 * // { days: [{ day: "2026-07-06", value: 2 }, …],
 * //   years: [2026], min: 2, max: 9 }
 */
export function toCalendar(
  rows: readonly Row[],
  spec: CalendarSpec,
): CalendarModel {
  if (rows.length === 0) return emptyCalendar();
  assertColumns(rows[0] ?? {}, spec.date, [spec.value]);
  const byDay = keptDays(rows, spec);
  if (byDay.size === 0) return emptyCalendar();
  const days = [...byDay.keys()].sort().map((day) => ({
    day,
    value: byDay.get(day)!,
  }));
  const values = days.map((entry) => entry.value);
  return {
    years: yearsOf(days),
    days,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

function emptyCalendar(): CalendarModel {
  return { years: [], days: [], min: 0, max: 0 };
}

/** The day → value map, last row of a repeated day winning. */
function keptDays(
  rows: readonly Row[],
  spec: CalendarSpec,
): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const day = calendarDay(row[spec.date]);
    const value = toY(row[spec.value]);
    if (day === undefined || value === null) continue;
    byDay.set(day, value);
  }
  return byDay;
}

/** Every distinct year the days fall in, ascending. */
function yearsOf(days: readonly { readonly day: string }[]): number[] {
  const years = new Set<number>();
  for (const { day } of days) years.add(Number(day.slice(0, 4)));
  return [...years].sort((a, b) => a - b);
}
