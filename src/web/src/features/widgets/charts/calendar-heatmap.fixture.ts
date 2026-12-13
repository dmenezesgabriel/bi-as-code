import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";

/**
 * The calendar stories' fence: one row per day, ordered by date, as a page
 * writes it. The date column arrives as a `Date` (what DuckDB's `DATE`
 * gives the client); `/regional-orders` casts to `varchar` and exercises
 * the other accepted form.
 */
export const DAILY_ORDERS: SqlBlock = {
  name: "daily_orders",
  sql: "select order_date, channel, orders from daily_orders",
};

const day = (month: number, date: number): Date =>
  new Date(Date.UTC(2026, month - 1, date));

/** Three weeks of July 2026, one quiet stretch and one busy — the shape a
 * contribution graph reads at a glance. */
export const DAILY_ROWS: Row[] = [
  { order_date: day(7, 6), channel: "Direct", orders: 2 },
  { order_date: day(7, 7), channel: "Direct", orders: 5 },
  { order_date: day(7, 8), channel: "Direct", orders: 3 },
  { order_date: day(7, 9), channel: "Marketplace", orders: 8 },
  { order_date: day(7, 10), channel: "Marketplace", orders: 6 },
  { order_date: day(7, 13), channel: "Direct", orders: 1 },
  { order_date: day(7, 14), channel: "Direct", orders: 4 },
  { order_date: day(7, 15), channel: "Marketplace", orders: 9 },
  { order_date: day(7, 16), channel: "Direct", orders: 2 },
  { order_date: day(7, 20), channel: "Direct", orders: 6 },
  { order_date: day(7, 21), channel: "Marketplace", orders: 3 },
];

/** `DAILY_ROWS` with 2026-07-20 missing — a day the fence did not return. */
export const SPARSE_ROWS: Row[] = DAILY_ROWS.filter(
  (row) => (row.order_date as Date).getUTCDate() !== 20,
);

/** One day a month over 2025 and 2026: two calendars, each with cells. */
export const TWO_YEAR_ROWS: Row[] = [
  { order_date: new Date(Date.UTC(2025, 11, 1)), channel: "Direct", orders: 4 },
  {
    order_date: new Date(Date.UTC(2025, 11, 25)),
    channel: "Direct",
    orders: 1,
  },
  { order_date: day(1, 1), channel: "Marketplace", orders: 7 },
  { order_date: day(6, 15), channel: "Direct", orders: 2 },
];

/** The applied option, narrowed to what a calendar story asserts. */
export interface CalendarOptionProbe {
  calendar?: {
    range?: string;
    top?: number;
    cellSize?: [string, number];
    itemStyle?: { color?: string };
  }[];
  series?: { type?: string; calendarIndex?: number; data?: unknown[] }[];
  visualMap?: {
    min?: number;
    max?: number;
    show?: boolean;
    text?: string[];
    inRange?: { color?: string[] };
  }[];
  tooltip?: { formatter?: unknown }[];
}
