import { act, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { Row } from "../../data/types";
import type { FilterIds } from "../../filters/filter-ids";
import type { Filters } from "../../filters/filters";
import { renderWithPageFilters } from "../../filters/page-filters.fixture";
import { usePageFilters } from "../../filters/page-filters-context";
import type { SqlBlock } from "../../pages/types";
import { useRepeatValues } from "./repeat-values";

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };

const REGION_ROWS: Row[] = [
  { region: "West", week: 1 },
  { region: "North", week: 1 },
  { region: "West", week: 2 },
  { region: null, week: 2 },
];

/** The distinct-value rows the filtered lane returns: one `value` column. */
const VALUE_ROWS: Row[] = [
  { value: "West" },
  { value: "North" },
  { value: null },
];

const VALUES_QUERY = `select distinct "region" as value from (select * from orders) where "region" is not null and ("region" = ?)`;

/**
 * Mounts `useRepeatValues` as a compiled page does and pushes every read
 * into `reads` for the assertions. `page()` hands the test the page's
 * collection, so it can change a value as a reader's pick would.
 */
function renderRepeatValues({
  db = FakeDuckDb.withRows(REGION_ROWS),
  filters = ["region"] as FilterIds,
  url,
}: {
  db?: FakeDuckDb;
  filters?: FilterIds;
  url?: string;
} = {}) {
  const reads: ReturnType<typeof useRepeatValues>[] = [];
  let page: Filters | undefined;
  function ReadProbe() {
    page = usePageFilters();
    const read = useRepeatValues("orders", "region", filters);
    useEffect(() => {
      reads.push(read);
    }, [read]);
    return null;
  }
  renderWithPageFilters({
    db,
    sqlBlocks: [ORDERS],
    url,
    children: <ReadProbe />,
  });
  return { db, latest: () => reads[reads.length - 1], page: () => page };
}

/** A fake whose distinct-value query answers `VALUE_ROWS`, its fence the registry rows. */
function valuesDb(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(REGION_ROWS, (sql) =>
    sql.includes("as value") ? VALUE_ROWS : null,
  );
}

describe("useRepeatValues", () => {
  it("reads the distinct values of the registry's own rows when no filter narrows them", async () => {
    const { db, latest } = renderRepeatValues();

    await waitFor(() => expect(latest()?.values).toEqual(["North", "West"]));
    expect(db.queries.map((query) => query.sql)).not.toContain(VALUES_QUERY);
    expect(latest()?.result?.status).toBe("success");
  });

  it("reads the shaped query's value rows once a filter narrows, binding the predicate", async () => {
    const { db, latest } = renderRepeatValues({
      db: valuesDb(),
      url: "?region=West",
    });

    await waitFor(() => expect(latest()?.values).toEqual(["North", "West"]));
    expect(db.queries).toContainEqual({
      sql: VALUES_QUERY,
      params: ["West"],
    });
  });

  it("keeps the values it painted while a newer values query runs", async () => {
    const db = valuesDb();
    const { latest, page } = renderRepeatValues({ db, url: "?region=West" });
    await waitFor(() => expect(latest()?.values).toEqual(["North", "West"]));

    db.holdWhen = (sql) =>
      sql.includes("as value") ? new Promise<Row[]>(() => {}) : null;
    act(() => {
      page()!.ensure("region").value = "North";
    });

    await waitFor(() => expect(latest()?.pending).toBe(true));
    expect(latest()?.values).toEqual(["North", "West"]);
  });

  it("reports no values while the first read is still loading", () => {
    const { latest } = renderRepeatValues({ db: FakeDuckDb.pending() });

    expect(latest()?.result?.status).toBe("loading");
    expect(latest()?.values).toBeUndefined();
  });

  it("reports zero values when the fence holds none, never undefined", async () => {
    const { latest } = renderRepeatValues({ db: FakeDuckDb.withRows([]) });

    await waitFor(() => expect(latest()?.values).toEqual([]));
  });

  it("reports the query's failure with no values to iterate", async () => {
    const { latest } = renderRepeatValues({
      db: FakeDuckDb.failing("no such table: orders"),
    });

    await waitFor(() => expect(latest()?.result?.status).toBe("error"));
    expect(latest()?.values).toBeUndefined();
  });
});
