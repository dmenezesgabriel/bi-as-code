import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FilterIds } from "../../filters/filter-ids";
import { FakeDuckDb } from "../../data/fake-duckdb";
import type { SqlBlock } from "../../pages/types";
import { renderWithRegistry } from "../value/registry-harness";
import { Column } from "./column";
import { saveCsv } from "./save-csv";
import {
  expectEmptyTable,
  expectFailedTable,
  expectOrdersRows,
  expectPendingTable,
} from "./table-result.harness";
import { Table } from "./table";
import type { PivotAggregate } from "./types";

vi.mock("./save-csv", () => ({ saveCsv: vi.fn() }));

const ORDERS: SqlBlock = { name: "orders", sql: "select * from orders" };

/**
 * Renders `<Table>` exactly as a compiled page does: the component map
 * mounts it inside the page's `QueryRegistryProvider`, which is why a fake
 * `DuckDb` — not seeded props — decides which result `data` resolves to.
 * `url` seeds a page filter for the `filters`-prop tests.
 */
function renderTable({
  db = new FakeDuckDb(),
  blocks = [ORDERS],
  data = "orders",
  pageSize,
  provider = true,
  filters,
  url,
  children,
  pivot,
  value,
  agg,
}: {
  db?: FakeDuckDb;
  blocks?: SqlBlock[];
  data?: string;
  pageSize?: number;
  provider?: boolean;
  filters?: FilterIds;
  url?: string;
  children?: ReactNode;
  pivot?: string;
  value?: string;
  agg?: PivotAggregate;
} = {}) {
  return renderWithRegistry(
    <Table
      data={data}
      pageSize={pageSize}
      filters={filters}
      pivot={pivot}
      value={value}
      agg={agg}
    >
      {children}
    </Table>,
    { db, blocks, provider, url },
  );
}

describe("Table", () => {
  beforeEach(() => {
    vi.mocked(saveCsv).mockClear();
  });

  /** Renders the table over twelve numbered rows — the two-page fixture. */
  function renderTwelveRows(): FakeDuckDb {
    const db = new FakeDuckDb();
    db.rows = Array.from({ length: 12 }, (_, i) => ({ n: i + 1 }));
    renderTable({ db });
    return db;
  }

  it("renders the named query's rows as a sortable, paginated table", async () => {
    const db = new FakeDuckDb();
    db.rows = [
      { region: "West", orders: 140 },
      { region: "North", orders: 120 },
    ];
    renderTable({ db });

    await expectOrdersRows();
  });

  it("marks a filter-bound table for intent warming, not a plain one", async () => {
    const db = new FakeDuckDb();
    db.rows = [{ region: "West", orders: 140 }];
    renderTable({ db, filters: "region" });
    await expectOrdersRows();
    expect(
      document.querySelector("table")?.closest("[data-warm-intent]"),
    ).not.toBeNull();
    cleanup();

    renderTable({ db });
    await expectOrdersRows();
    expect(
      document.querySelector("table")?.closest("[data-warm-intent]"),
    ).toBeNull();
  });

  it("downloads the named query's rows as <data>.csv", async () => {
    const db = new FakeDuckDb();
    db.rows = [{ region: "West", orders: 140 }];
    renderTable({ db });

    fireEvent.click(
      await screen.findByRole("button", { name: "Download CSV" }),
    );

    expect(saveCsv).toHaveBeenCalledWith(
      "orders.csv",
      "\ufeffRegion,Orders\r\nWest,140",
    );
  });

  it("downloads under the <Column> titles when columns are chosen", async () => {
    const db = new FakeDuckDb();
    db.rows = [{ region: "West", orders: 140 }];
    renderTable({
      db,
      children: [<Column key="r" id="region" title="Area" />],
    });

    fireEvent.click(
      await screen.findByRole("button", { name: "Download CSV" }),
    );

    expect(saveCsv).toHaveBeenCalledWith("orders.csv", "\ufeffArea\r\nWest");
  });

  it("pages at 10 rows by default", async () => {
    renderTwelveRows();

    expect(await screen.findByText("Page 1 of 2 · 12 rows")).toBeVisible();
    expect(screen.getAllByRole("row")).toHaveLength(11);
  });

  it("honors a pageSize prop", async () => {
    const db = new FakeDuckDb();
    db.rows = Array.from({ length: 6 }, (_, i) => ({ n: i + 1 }));
    renderTable({ db, pageSize: 5 });

    expect(await screen.findByText("Page 1 of 2 · 6 rows")).toBeVisible();
    expect(screen.getAllByRole("row")).toHaveLength(6);
  });

  it("shows a loading skeleton while the query is in flight", async () => {
    await expectPendingTable((db) => renderTable({ db }));
  });

  it("shows an inline error naming the query when the query fails", async () => {
    await expectFailedTable((db) => renderTable({ db }));
  });

  it("shows the empty state when the named query returns no rows", async () => {
    await expectEmptyTable((db) => renderTable({ db }));
  });

  it("shows an inline alert naming a data value no sql block declares", async () => {
    renderTable({ data: "ghost" });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ghost");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows the same unknown-name alert outside a query registry", async () => {
    renderTable({ provider: false });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("orders");
  });

  it("wraps the fence with the declared filter's bound predicate", async () => {
    const db = new FakeDuckDb();
    db.rowsWhen = (sql) =>
      sql.includes('where "region" = ?')
        ? [{ region: "West", orders: 140 }]
        : [
            { region: "West", orders: 140 },
            { region: "North", orders: 120 },
          ];
    renderTable({ db, filters: "region", url: "?region=West" });

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "West" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "North" })).toBeNull();
    expect(db.queries).toContainEqual({
      sql: `select * from (select * from orders) where "region" = ?`,
      params: ["West"],
    });
  });

  it("sorts and pages without re-querying the registry", async () => {
    const db = renderTwelveRows();

    await screen.findByText("Page 1 of 2 · 12 rows");
    fireEvent.click(screen.getByRole("button", { name: "N" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));

    expect(screen.getByText("Page 2 of 2 · 12 rows")).toBeVisible();
    expect(db.queries).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getAllByRole("columnheader")[0]).toHaveAttribute(
        "aria-sort",
        "descending",
      ),
    );
  });

  describe("with <Column> children", () => {
    const REVENUE = [
      { region: "West", revenue: 6100, share: 0.394 },
      { region: "North", revenue: 4800, share: 0.31 },
    ];

    // MDX emits carrier children as a bare array, which is what these mimic.
    const columnEls = (...specs: Parameters<typeof Column>[0][]) =>
      specs.map((spec) => <Column key={spec.id} {...spec} />);

    it("shows only the listed columns, in order, with their fmt and title", async () => {
      const db = new FakeDuckDb();
      db.rows = REVENUE;
      renderTable({
        db,
        children: columnEls(
          { id: "share", fmt: "pct1", title: "Share" },
          { id: "region" },
        ),
      });

      await screen.findByRole("table");
      expect(
        screen.getAllByRole("columnheader").map((th) => th.textContent),
      ).toEqual(["Share", "Region"]);
      expect(screen.getAllByRole("cell").map((td) => td.textContent)).toEqual([
        "39.4%",
        "West",
        "31.0%",
        "North",
      ]);
    });

    it("alerts, naming the available columns, for an id the result lacks", async () => {
      const db = new FakeDuckDb();
      db.rows = REVENUE;
      renderTable({ db, children: columnEls({ id: "revnue" }) });

      expect(await screen.findByRole("alert")).toHaveTextContent(
        'orders: column "revnue" is not in the result — available: region, revenue, share',
      );
    });

    it("alerts for a fmt the column cannot take", async () => {
      const db = new FakeDuckDb();
      db.rows = REVENUE;
      renderTable({ db, children: columnEls({ id: "region", fmt: "usd" }) });

      expect(await screen.findByRole("alert")).toHaveTextContent('fmt="usd"');
    });

    it("alerts for a child that is not a <Column>", () => {
      renderTable({ children: [<p key="p">stray</p>] });

      expect(screen.getByRole("alert")).toHaveTextContent(
        "orders: only accepts <Column> children",
      );
    });
  });
});

describe("Table with a pivot", () => {
  const WEEK_REGION = [
    { week: "2026-01-05", region: "North", orders: 3 },
    { week: "2026-01-05", region: "South", orders: 2 },
    { week: "2026-01-05", region: "North", orders: 4 },
    { week: "2026-01-12", region: "West", orders: 7 },
  ];

  const headers = () =>
    screen.getAllByRole("columnheader").map((th) => th.textContent);

  const bodyRows = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((tr) =>
        [...(tr as HTMLTableRowElement).cells].map((td) => td.textContent),
      );

  function renderPivot({
    rows = WEEK_REGION,
    pivot = "region",
    value = "orders",
    agg,
    pageSize,
    children,
  }: {
    rows?: Record<string, unknown>[];
    pivot?: string;
    value?: string;
    agg?: PivotAggregate;
    pageSize?: number;
    children?: ReactNode;
  } = {}) {
    const db = new FakeDuckDb();
    db.rows = rows;
    renderTable({ db, pivot, value, agg, pageSize, children });
  }

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("turns the pivot values into columns and sums the measure per week", async () => {
    renderPivot();

    expect(await screen.findByRole("table")).toBeVisible();
    expect(headers()).toEqual(["Week", "North", "South", "West"]);
    expect(bodyRows()).toEqual([
      ["2026-01-05", "7", "2", "0"],
      ["2026-01-12", "0", "0", "7"],
    ]);
  });

  it("counts non-null measure values with agg=count", async () => {
    renderPivot({ agg: "count" });

    expect(await screen.findByRole("table")).toBeVisible();
    expect(bodyRows()).toEqual([
      ["2026-01-05", "2", "1", "0"],
      ["2026-01-12", "0", "0", "1"],
    ]);
  });

  it("alerts when the pivot column is not in the result", async () => {
    renderPivot({ pivot: "regionn" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'column "regionn" is not in the result — available: week, region, orders',
    );
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("alerts when the aggregate is not sum or count", async () => {
    renderPivot({ agg: "avg" as PivotAggregate });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'agg="avg" is not an aggregate',
    );
  });

  it("alerts when the pivot would generate more than 100 columns", async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({
      week: "w1",
      region: `r${i}`,
      orders: 1,
    }));
    renderPivot({ rows });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      '101 distinct "region" values exceed the 100-column pivot limit',
    );
  });

  const ORDER_LOG = [
    { order_date: "2026-07-06", week: 1, region: "North", orders: 14 },
    { order_date: "2026-07-06", week: 1, region: "South", orders: 8 },
    { order_date: "2026-07-13", week: 2, region: "North", orders: 13 },
  ];

  it("names the row keys with <Column> children, keeping a filter column out", async () => {
    renderPivot({
      rows: ORDER_LOG,
      children: [<Column key="w" id="week" title="Trading week" />],
    });

    expect(await screen.findByRole("table")).toBeVisible();
    expect(headers()).toEqual(["Trading week", "North", "South"]);
    expect(bodyRows()).toEqual([
      ["1", "14", "8"],
      ["2", "13", "0"],
    ]);
  });

  it("downloads only the named row keys with the generated columns", async () => {
    renderPivot({
      rows: ORDER_LOG,
      children: [<Column key="w" id="week" />],
    });

    fireEvent.click(
      await screen.findByRole("button", { name: "Download CSV" }),
    );

    expect(saveCsv).toHaveBeenCalledWith(
      "orders.csv",
      "\ufeffWeek,North,South\r\n1,14,8\r\n2,13,0",
    );
  });

  it("alerts when a <Column> child is the pivot column", async () => {
    renderPivot({
      rows: ORDER_LOG,
      children: [<Column key="r" id="region" />],
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'row key "region" is the pivot column',
    );
  });

  it("alerts when a <Column> child names no result column", async () => {
    renderPivot({
      rows: ORDER_LOG,
      children: [<Column key="d" id="day" />],
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'row key "day" is not in the result',
    );
  });

  function pivotDb(): FakeDuckDb {
    const db = new FakeDuckDb();
    db.rows = WEEK_REGION;
    return db;
  }

  it("alerts when pivot has no value, naming the missing measure", async () => {
    renderTable({ db: pivotDb(), pivot: "region" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'pivot="region" needs value="<measure>"',
    );
  });

  it("alerts when value has no pivot, naming the missing column", async () => {
    renderTable({ db: pivotDb(), value: "orders" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'value="orders" needs pivot="<column>"',
    );
  });

  it("alerts when agg is given without a pivot and value", async () => {
    renderTable({ db: pivotDb(), agg: "count" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      'agg="count" needs pivot="<column>" and value="<measure>"',
    );
  });

  it("shows the empty state for a result with no rows", async () => {
    renderPivot({ rows: [] });

    expect(await screen.findByText("0 rows")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the empty state when every pivot value is null", async () => {
    renderPivot({
      rows: [{ week: "w1", region: null, orders: 3 }],
    });

    expect(await screen.findByText("0 rows")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("downloads the generated columns under their pivot titles", async () => {
    renderPivot();

    fireEvent.click(
      await screen.findByRole("button", { name: "Download CSV" }),
    );

    expect(saveCsv).toHaveBeenCalledWith(
      "orders.csv",
      "\ufeffWeek,North,South,West\r\n2026-01-05,7,2,0\r\n2026-01-12,0,0,7",
    );
  });

  it("hides a generated column from the Columns menu", async () => {
    renderPivot();

    fireEvent.click(await screen.findByRole("button", { name: "Columns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "South" }));

    expect(headers()).toEqual(["Week", "North", "West"]);
    expect(
      window.localStorage.getItem("biac.table-columns:/:orders"),
    ).toContain("pivot:text:South");
  });
});
