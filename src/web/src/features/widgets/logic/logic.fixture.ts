import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import type { SqlBlock } from "../../pages/types";

/** The fence the branch stories count, and a second one for `<ElseIf>`. */
export const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
export const KPI: SqlBlock = { name: "kpi", sql: "select * from kpi" };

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
