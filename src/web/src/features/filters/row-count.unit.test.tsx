import { render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../data/fake-duckdb";
import { DuckDbProvider } from "../data/runtime";
import type { Row } from "../data/types";
import { QueryRegistryProvider } from "../pages/query-registry";
import type { SqlBlock } from "../pages/types";
import { FakeFilterUrlPort } from "./fake-url-port";
import type { FilterIds } from "./filter-ids";
import { FiltersProvider } from "./page-filters-context";
import { countShape, useRowCount } from "./row-count";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };
const ALL_ROWS: Row[] = [{ region: "West" }, { region: "North" }];
const COUNTED = `select count(*) as match_count from (select * from orders) where "region" = ?`;

/**
 * Mounts `useRowCount` exactly as a compiled page would: the registry over a
 * fake runtime, inside the page's `FiltersProvider` seeded through the URL.
 * Every read the hook reports is pushed into `reads` for the assertions.
 */
function renderRowCount({
  db = FakeDuckDb.withRows(ALL_ROWS),
  filters = ["region"] as FilterIds,
  url,
}: {
  db?: FakeDuckDb;
  filters?: FilterIds;
  url?: string;
} = {}) {
  const reads: ReturnType<typeof useRowCount>[] = [];
  function ReadProbe() {
    const read = useRowCount("orders", filters);
    useEffect(() => {
      reads.push(read);
    }, [read]);
    return null;
  }
  render(
    <DuckDbProvider db={db}>
      <QueryRegistryProvider sqlBlocks={[ORDERS]} sqlTables={{}} params={{}}>
        <FiltersProvider port={new FakeFilterUrlPort(url)}>
          <ReadProbe />
        </FiltersProvider>
      </QueryRegistryProvider>
    </DuckDbProvider>,
  );
  return { db, latest: () => reads[reads.length - 1] };
}

describe("useRowCount", () => {
  it("counts the registry's own rows when no filter narrows them", async () => {
    const { db, latest } = renderRowCount();

    await waitFor(() => expect(latest()?.count).toBe(2));
    expect(db.queries.map((query) => query.sql)).not.toContain(COUNTED);
  });

  it("reads the shaped re-query's match_count once a filter narrows", async () => {
    const db = FakeDuckDb.withRowsWhen(ALL_ROWS, (sql) =>
      sql.includes("match_count") ? [{ match_count: 1 }] : null,
    );

    const { db: fake, latest } = renderRowCount({ db, url: "?region=West" });

    await waitFor(() => expect(latest()?.count).toBe(1));
    expect(fake.queries).toContainEqual({ sql: COUNTED, params: ["West"] });
  });

  it("reports no count while the first read is still loading", () => {
    const { latest } = renderRowCount({ db: FakeDuckDb.pending() });

    expect(latest()?.result?.status).toBe("loading");
    expect(latest()?.count).toBeUndefined();
  });
});

describe("countShape", () => {
  it("counts the fence's rows under the predicate, binding both param lists", () => {
    const query = countShape(
      { sql: "select * from orders where id > ?", params: [3], errors: [] },
      { sql: `contains(lower("region"), lower(?))`, params: ["we"] },
    );

    expect(query).toEqual({
      sql: `select count(*) as match_count from (select * from orders where id > ?) where contains(lower("region"), lower(?))`,
      params: [3, "we"],
      errors: [],
    });
  });
});
