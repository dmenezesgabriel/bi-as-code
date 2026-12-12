import { formatMonthDay } from "../value/format";

/**
 * The text a date axis ticks on: the month on the first tick and at every
 * month change, the bare day everywhere else, and the year only on a tick
 * that opens a year the domain crosses. A reader scanning an axis of days
 * needs one anchor per month, not a month repeated on every tick — and a
 * "5" under a day in January is unambiguous once "Jan 5" opened the axis.
 */

/** Epoch ms of `value`'s UTC calendar month. */
function monthKey(value: number): number {
  const date = new Date(value);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

/**
 * A labeler for a time axis' ticks: `value → text`, where the first tick and
 * any tick whose month differs from the date before it name their month, and
 * a tick that opens a year in a domain crossing one carries the year too.
 * Dates are read on the UTC clock, sorted and deduped, so a domain handed
 * over in any order labels the same way.
 *
 * @example
 * const label = timeTickLabels([new Date("2026-01-05"), new Date("2026-01-06")]);
 * label(Date.UTC(2026, 0, 6)); // "6"
 */
export function timeTickLabels(
  domain: readonly unknown[],
): (value: unknown) => string {
  const dates = [
    ...new Set(
      domain
        .filter((cell): cell is Date => cell instanceof Date)
        .map((date) => date.getTime()),
    ),
  ].sort((a, b) => a - b);
  const spansYears =
    dates.length > 0 &&
    new Date(dates[0]!).getUTCFullYear() !==
      new Date(dates[dates.length - 1]!).getUTCFullYear();
  return (value) => {
    const at = Number(value);
    const before = predecessor(dates, at);
    const opensMonth =
      before === undefined || monthKey(before) !== monthKey(at);
    if (!opensMonth) return String(new Date(at).getUTCDate());
    const opensYear =
      before === undefined ||
      new Date(before).getUTCFullYear() !== new Date(at).getUTCFullYear();
    return formatMonthDay(new Date(at), spansYears && opensYear);
  };
}

/**
 * The tick values that open a month after the axis' first tick — the labels
 * a fit must keep shown so no span of the axis loses its month. The axis'
 * first tick always names a month, so it is not repeated here.
 *
 * @example
 * monthChangeTicks([Date.UTC(2026, 0, 30), Date.UTC(2026, 1, 1)]); // [Feb 1]
 */
export function monthChangeTicks(ticks: readonly number[]): number[] {
  const sorted = [...new Set(ticks)].sort((a, b) => a - b);
  const opens: number[] = [];
  sorted.forEach((tick, index) => {
    const before = sorted[index - 1];
    if (before !== undefined && monthKey(before) !== monthKey(tick)) {
      opens.push(tick);
    }
  });
  return opens;
}

/**
 * Whether a tick label spells a month out — the labels a fit must not drop
 * while they still fit. A bare day reads as digits only.
 *
 * @example
 * isMonthLabel("Jan 5"); // true
 * isMonthLabel("5");     // false
 */
export function isMonthLabel(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

/** The largest date strictly before `value`, if the domain holds one. */
function predecessor(
  dates: readonly number[],
  value: number,
): number | undefined {
  let found: number | undefined;
  for (const date of dates) {
    if (date < value) found = date;
    else break;
  }
  return found;
}
