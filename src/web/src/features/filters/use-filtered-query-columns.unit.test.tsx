import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import type { FilterPredicate } from "../crossfilter/types";
import { FakeDuckDb } from "../data/fake-duckdb";
import { DuckDbProvider } from "../data/runtime";
import type { Row } from "../data/types";
import type { InterpolatedQuery } from "../pages/interpolate";
import { QueryRegistryProvider } from "../pages/query-registry";
import type { QueryResult, SqlBlock, SqlTableMap } from "../pages/types";
import {
  dimensionGridClauses,
  dimensionGridQuery,
  dimensionGridValueFor,
  deserializeDimensionGrid,
  EMPTY_DIMENSION_GRID,
  serializeDimensionGrid,
  type DimensionGridValue,
} from "../widgets/inputs/dimension-grid-model";
import { FakeFilterUrlPort } from "./fake-url-port";
import type { FilterIds } from "./filter-ids";
import type { Filters } from "./filters";
import { FiltersProvider, usePageFilters } from "./page-filters-context";
import { usePageFilter } from "./use-page-filter";
import {
  useFilteredQueryColumns,
  type FilteredColumnRead,
} from "./use-filtered-query-rows";

const ORDERS_BLOCK: SqlBlock = { name: "orders", sql: "select * from orders" };
const ORDERS_QUERY: InterpolatedQuery = {
  sql: "select * from orders",
  params: [],
  errors: [],
};
const COLUMNS = ["region", "channel"];
const METRIC = "count(*)";
const LIMIT = 10;

/** The URL one grid value takes — the shape the component writes. */
const gridUrl = (value: DimensionGridValue): string =>
  `?grid=${encodeURIComponent(JSON.stringify(value))}`;

/** The aggregate a column must ask for, built from the model the component uses. */
const columnQuery = (
  dimension: string,
  predicate?: FilterPredicate,
  selected: readonly string[] = [],
): { sql: string; params: readonly unknown[] } => {
  const { sql, params } = dimensionGridQuery({
    block: ORDERS_QUERY,
    dimension,
    metric: METRIC,
    limit: LIMIT,
    predicate,
    selected,
  });
  return { sql, params };
};

/**
 * The probe wires the grid's filter and the keyed hook the way the widget
 * will: one named filter publishing a clause per dimension, and one query
 * client per dimension reading the values picked in its own column.
 */
function ColumnsProbe({
  name,
  filters,
  owner,
  columns,
  onEmit,
  onFilters,
}: {
  name: string;
  filters: FilterIds | undefined;
  owner: string;
  columns: readonly string[];
  onEmit: (reads: ReadonlyMap<string, FilteredColumnRead>) => void;
  onFilters: (filters: Filters | undefined) => void;
}) {
  const pageFilters = usePageFilters();
  const filter = usePageFilter<DimensionGridValue>(owner, {
    column: false,
    clauses: dimensionGridClauses,
    serialize: serializeDimensionGrid,
    deserialize: (raw) => deserializeDimensionGrid(raw) ?? EMPTY_DIMENSION_GRID,
  });
  // A fresh closure every render — the hook must not reconnect on it.
  const reads = useFilteredQueryColumns(
    name,
    filters,
    filter,
    columns,
    (block, dimension, predicate, value) =>
      dimensionGridQuery({
        block,
        dimension,
        metric: METRIC,
        limit: LIMIT,
        predicate,
        selected: dimensionGridValueFor(value, dimension),
      }),
  );
  useEffect(() => {
    onEmit(reads);
  }, [reads, onEmit]);
  useEffect(() => {
    onFilters(pageFilters);
  }, [pageFilters, onFilters]);
  return null;
}

function renderColumns({
  db = new FakeDuckDb(),
  blocks = [ORDERS_BLOCK],
  tables = { orders: "data/orders.parquet" },
  url,
  name = "orders",
  filters,
  owner = "grid",
  columns = COLUMNS,
  withFilters = true,
}: {
  db?: FakeDuckDb;
  blocks?: SqlBlock[];
  tables?: SqlTableMap;
  url?: string;
  name?: string;
  filters?: FilterIds;
  owner?: string;
  columns?: readonly string[];
  withFilters?: boolean;
} = {}) {
  const port = new FakeFilterUrlPort(url);
  const emitted: ReadonlyMap<string, FilteredColumnRead>[] = [];
  const filtersRef: { current: Filters | undefined } = { current: undefined };
  const page = (liveColumns: readonly string[]) => {
    const probe = (
      <ColumnsProbe
        name={name}
        filters={filters}
        owner={owner}
        columns={liveColumns}
        onEmit={(reads) => {
          emitted.push(reads);
        }}
        onFilters={(pageFilters) => {
          filtersRef.current = pageFilters;
        }}
      />
    );
    return (
      <DuckDbProvider db={db}>
        <QueryRegistryProvider
          sqlBlocks={blocks}
          sqlTables={tables}
          params={{}}
        >
          {withFilters ? (
            <FiltersProvider port={port}>{probe}</FiltersProvider>
          ) : (
            probe
          )}
        </QueryRegistryProvider>
      </DuckDbProvider>
    );
  };
  const view = render(page(columns));
  return {
    db,
    filtersRef,
    latest: (): ReadonlyMap<string, FilteredColumnRead> =>
      emitted[emitted.length - 1] ?? new Map(),
    rerender: (next: readonly string[]) => view.rerender(page(next)),
    unmount: view.unmount,
  };
}

/** One column's landed result. */
const resultOf = (
  reads: ReadonlyMap<string, FilteredColumnRead>,
  column: string,
): QueryResult | undefined => reads.get(column)?.result;

/** Rows a fake answers for a dimension's aggregate, so columns stay distinguishable. */
const rowsPerColumn =
  (rows: Record<string, Row>) =>
  (sql: string): Row[] | null => {
    const dimension = Object.keys(rows).find((key) =>
      sql.includes(`"${key}" as dimension_value`),
    );
    return dimension === undefined ? null : [rows[dimension]!];
  };

const columnQueries = (db: FakeDuckDb, dimension: string) =>
  db.queries.filter((query) =>
    query.sql.includes(`"${dimension}" as dimension_value`),
  );

describe("useFilteredQueryColumns", () => {
  it("asks one aggregate per column and lands each column's own rows", async () => {
    const db = new FakeDuckDb();
    db.rowsWhen = rowsPerColumn({
      region: { dimension_value: "West", metric_value: 3 },
      channel: { dimension_value: "Direct", metric_value: 2 },
    });
    const { latest } = renderColumns({ db });

    await waitFor(() =>
      expect(resultOf(latest(), "region")?.status).toBe("success"),
    );
    await waitFor(() =>
      expect(resultOf(latest(), "channel")?.status).toBe("success"),
    );
    expect(columnQueries(db, "region")).toEqual([columnQuery("region")]);
    expect(columnQueries(db, "channel")).toEqual([columnQuery("channel")]);
    expect(resultOf(latest(), "region")).toEqual({
      status: "success",
      rows: [{ dimension_value: "West", metric_value: 3 }],
    });
    expect(resultOf(latest(), "channel")).toEqual({
      status: "success",
      rows: [{ dimension_value: "Direct", metric_value: 2 }],
    });
  });

  it("narrows a column by the other columns' picks and not by its own", async () => {
    const { db } = renderColumns({
      url: gridUrl({ region: ["West"] }),
    });

    await waitFor(() =>
      expect(columnQueries(db, "region")).toContainEqual(
        columnQuery("region", undefined, ["West"]),
      ),
    );
    expect(columnQueries(db, "channel")).toContainEqual(
      columnQuery("channel", { sql: `"region" IN (?)`, params: ["West"] }),
    );
    expect(columnQueries(db, "region")).toHaveLength(1);
  });

  it("re-queries every column when one column's picks change", async () => {
    const { db, filtersRef } = renderColumns();
    await waitFor(() => expect(columnQueries(db, "region")).toHaveLength(1));

    act(() =>
      filtersRef.current
        ?.get("grid")
        ?.applySerialized(JSON.stringify({ region: ["West", "East"] })),
    );

    // The picked column re-runs too: its own picks decide which rows it pins.
    await waitFor(() =>
      expect(columnQueries(db, "region")).toContainEqual(
        columnQuery("region", undefined, ["West", "East"]),
      ),
    );
    expect(columnQueries(db, "region")).toHaveLength(2);
    expect(columnQueries(db, "channel")).toContainEqual(
      columnQuery("channel", {
        sql: `"region" IN (?, ?)`,
        params: ["West", "East"],
      }),
    );
  });

  it("lands a column's failure on that column alone", async () => {
    const db = new FakeDuckDb();
    db.failWhen = (sql) =>
      sql.includes(`"region" as dimension_value`) ? "aggregate failed" : null;
    const { latest } = renderColumns({ db });

    await waitFor(() =>
      expect(resultOf(latest(), "region")?.status).toBe("error"),
    );
    await waitFor(() =>
      expect(resultOf(latest(), "channel")?.status).toBe("success"),
    );
    const failure = resultOf(latest(), "region");
    expect(failure?.status).toBe("error");
    expect(failure?.status === "error" && failure.message).toContain(
      "aggregate failed",
    );
  });

  it("connects a column that appears later and stops one that leaves", async () => {
    const { db, filtersRef, rerender } = renderColumns({ columns: ["region"] });
    await waitFor(() => expect(columnQueries(db, "region")).toHaveLength(1));
    expect(columnQueries(db, "channel")).toEqual([]);

    rerender(COLUMNS);
    await waitFor(() => expect(columnQueries(db, "channel")).toHaveLength(1));

    rerender(["region"]);
    await waitFor(() => expect(columnQueries(db, "region")).toHaveLength(2));
    act(() =>
      filtersRef.current
        ?.get("grid")
        ?.applySerialized(JSON.stringify({ region: ["West"] })),
    );
    await waitFor(() => expect(columnQueries(db, "region")).toHaveLength(3));
    expect(columnQueries(db, "channel")).toHaveLength(1);
  });

  it("stops re-querying once the columns unmount", async () => {
    const { db, filtersRef, unmount } = renderColumns({
      url: gridUrl({ region: ["West"] }),
    });
    await waitFor(() => expect(columnQueries(db, "channel")).toHaveLength(1));

    unmount();
    const issued = db.queries.length;
    await act(async () => {
      filtersRef.current
        ?.get("grid")
        ?.applySerialized(JSON.stringify({ region: ["East"] }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(db.queries).toHaveLength(issued);
  });

  it("reads nothing for a column outside a FiltersProvider", async () => {
    const db = new FakeDuckDb();
    const { latest } = renderColumns({ db, withFilters: false });

    await waitFor(() => expect(resultOf(latest(), "region")).toBeUndefined());
    expect(db.queries).toEqual([{ sql: "select * from orders", params: [] }]);
  });

  it("names a failing fence on every column and asks no aggregate", async () => {
    const db = new FakeDuckDb();
    const { latest } = renderColumns({
      db,
      blocks: [{ name: "orders", sql: "select * from {{nope}}" }],
    });

    await waitFor(() =>
      expect(resultOf(latest(), "region")?.status).toBe("error"),
    );
    const failure = resultOf(latest(), "region");
    expect(failure?.status === "error" && failure.message).toContain("nope");
    expect(resultOf(latest(), "channel")).toEqual(failure);
    expect(db.queries).toEqual([]);
  });
});
