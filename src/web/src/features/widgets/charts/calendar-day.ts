/**
 * A result cell as a UTC calendar day key (`YYYY-MM-DD`) — the one spelling
 * a calendar cell, its year and its tooltip all agree on. A `Date` (what
 * DuckDB's `DATE` arrives as) is read on the UTC clock, the same clock
 * `formatValue` and the chart theme read dates on; a string contributes its
 * leading ISO day, so a fence that casts the date to `varchar` works too.
 * Anything that is not a real calendar day — a null, a blank, `2026-02-30`,
 * `2026-7-6` — returns `undefined` and the row does not draw.
 *
 * @example
 * calendarDay(new Date(Date.UTC(2026, 6, 6))); // "2026-07-06"
 * calendarDay("2026-07-06T23:30:00Z"); // "2026-07-06"
 * calendarDay("2026-07-06") // "2026-07-06"
 */
export function calendarDay(value: unknown): string | undefined {
  if (value instanceof Date) return dateDay(value);
  if (typeof value !== "string") return undefined;
  const match = ISO_DAY.exec(value);
  if (match === null) return undefined;
  return checkedDay(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** The leading `YYYY-MM-DD` of a string; anything after it is ignored. */
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

function dateDay(date: Date): string | undefined {
  if (Number.isNaN(date.getTime())) return undefined;
  return checkedDay(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
}

/**
 * The day key for one calendar position, or `undefined` when the position
 * does not exist — `Date.UTC` rolls `2026-02-30` into March, and the
 * round-trip check is what catches it.
 */
function checkedDay(
  year: number,
  monthIndex: number,
  day: number,
): string | undefined {
  if (year < 0 || year > 9999) return undefined;
  const at = new Date(Date.UTC(year, monthIndex, day));
  const exists =
    at.getUTCFullYear() === year &&
    at.getUTCMonth() === monthIndex &&
    at.getUTCDate() === day;
  if (!exists) return undefined;
  return `${String(year).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
