import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";

/** The fence the branch stories count, and a second one for `<ElseIf>`. */
export const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
export const KPI: SqlBlock = { name: "kpi", sql: "select * from kpi" };

/** The fence a filter-sourced repeat narrows: one row per fulfilment channel. */
export const CHANNEL_MIX: SqlBlock = {
  name: "channel_mix",
  sql: "select channel, share, orders from channel_mix",
};

/** The `channel_mix` rows, in the order the page's own table lists them. */
const CHANNELS: Row[] = [
  { channel: "Direct", share: 46, orders: 163 },
  { channel: "Marketplace", share: 32, orders: 113 },
  { channel: "Partner", share: 22, orders: 79 },
];

/**
 * A fake whose fence query narrows to the channel an iteration's predicate
 * binds, and whose other queries answer every channel — the option list a
 * `MultiSelect` over the same fence reads.
 *
 * @example
 * decorators: [withQueryData([CHANNEL_MIX], channelMixDb()), withPageFilters(new FakeFilterUrlPort("?channel=Direct"))]
 */
export function channelMixDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(CHANNELS, (sql, params) => {
    if (!sql.includes('where "channel" = ?')) return null;
    return CHANNELS.filter(
      (row) => params.length === 0 || row.channel === params[0],
    );
  });
}

/** What the unfiltered lane returns before any clause narrows the fence. */
const ALL_ROWS: Row[] = [{ region: "West" }, { region: "North" }];

/**
 * A fake whose row-count queries answer `count` rows and whose plain fence
 * queries answer `ALL_ROWS` — the count lane and the registry lane in one
 * double, because a branch reads both.
 *
 * @example
 * const chain = renderChain(countingDb(0), "?region=Atlantis");
 */
export function countingDb(count: number): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL_ROWS, (sql) =>
    sql.includes("match_count") ? [{ match_count: count }] : null,
  );
}

/**
 * `countingDb` per fence, keyed by the fence's own `from (…)` — the
 * `<If>`/`<ElseIf>` chain needs two different counts on one page.
 *
 * @example
 * countingDbByFence({ orders: 0, kpi: 3 });
 */
export function countingDbByFence(
  counts: Readonly<Record<string, number>>,
): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(ALL_ROWS, (sql) => {
    if (!sql.includes("match_count")) return null;
    const fence = Object.keys(counts).find((name) =>
      sql.includes(`from (select * from ${name})`),
    );
    return fence === undefined ? null : [{ match_count: counts[fence] }];
  });
}

/** The fence a repeat reads: one row per region and week. */
export const REGION_WEEK: SqlBlock = {
  name: "region_week",
  sql: "select * from region_week",
};

/** The rows the repeat fixture reads: one per region and week. */
const REGION_ROWS: Row[] = [
  { region: "North", week: 1, revenue: 480 },
  { region: "North", week: 2, revenue: 512 },
  { region: "South", week: 1, revenue: 370 },
  { region: "South", week: 2, revenue: 366 },
  { region: "West", week: 1, revenue: 610 },
  { region: "West", week: 2, revenue: 704 },
];

/** The distinct `region` values `REGION_ROWS` yields, in the comparator's order. */
export const REGIONS: readonly string[] = ["North", "South", "West"];

/**
 * A fake whose distinct-value query answers the fence's region values —
 * narrowed by the predicate's bound pick — and whose fence query answers one
 * region's rows once an iteration's clause binds. Keyed on params because the
 * wrapped sql is identical across iterations.
 *
 * @example
 * decorators: [withQueryData([REGION_WEEK], regionWeekDb())]
 */
export function regionWeekDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(REGION_ROWS, (sql, params) => {
    const picked = params[0];
    if (sql.includes("as value")) {
      return REGIONS.filter(
        (value) => picked === undefined || value === picked,
      ).map((value) => ({ value }));
    }
    if (picked === undefined) return null;
    return REGION_ROWS.filter((row) => row.region === picked);
  });
}
