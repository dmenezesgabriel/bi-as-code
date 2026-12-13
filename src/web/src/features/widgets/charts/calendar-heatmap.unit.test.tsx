import { cleanup, screen, waitFor } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { renderWithRegistry } from "../value/registry-harness";
import { CalendarHeatmap } from "./calendar-heatmap";
import {
  DAILY_ORDERS,
  DAILY_ROWS,
  type CalendarOptionProbe,
} from "./calendar-heatmap.fixture";
import {
  appliedOption,
  dbWith,
  expectPendingPulse,
  readyHost,
} from "./series-chart.fixture";
import type { CalendarHeatmapProps } from "./types";

const PROPS = {
  data: "daily_orders",
  date: "order_date",
  value: "orders",
} as const;

function noChart(): void {
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}

describe("<CalendarHeatmap>", () => {
  it("renders the named query's rows as one calendar per year", async () => {
    renderWithRegistry(<CalendarHeatmap {...PROPS} renderer="svg" />, {
      db: dbWith(DAILY_ROWS),
      blocks: [DAILY_ORDERS],
    });

    const host = await readyHost(document, 15000);
    await waitFor(() =>
      expect(host).toHaveAttribute(
        "aria-label",
        "calendar heatmap of orders by order_date",
      ),
    );
    const option = await appliedOption<CalendarOptionProbe>(document);
    expect(option.calendar).toHaveLength(1);
    expect(option.calendar?.[0]?.range).toBe("2026");
    expect(option.series).toHaveLength(1);
    expect(option.series?.[0]?.type).toBe("heatmap");
    expect(option.series?.[0]?.data).toEqual([
      ["2026-07-06", 2],
      ["2026-07-07", 5],
      ["2026-07-08", 3],
      ["2026-07-09", 8],
      ["2026-07-10", 6],
      ["2026-07-13", 1],
      ["2026-07-14", 4],
      ["2026-07-15", 9],
      ["2026-07-16", 2],
      ["2026-07-20", 6],
      ["2026-07-21", 3],
    ]);
    expect(option.visualMap?.[0]?.min).toBe(1);
    expect(option.visualMap?.[0]?.max).toBe(9);
  });

  it("reserves the calendar's own 170 px when the author sets no height", async () => {
    renderWithRegistry(<CalendarHeatmap {...PROPS} renderer="svg" />, {
      db: dbWith(DAILY_ROWS),
      blocks: [DAILY_ORDERS],
    });

    const host = await readyHost(document, 15000);
    expect(host).toHaveStyle({ height: "170px" });
    const option = await appliedOption<CalendarOptionProbe>(document);
    // 170 px minus the 38 px strip: a 132 px band, 15 px cells, 3 px of
    // slack split above and below the grid (24 + 1.5).
    expect(option.calendar?.[0]?.top).toBe(25.5);
  });

  it("draws one calendar per year when the rows span two", async () => {
    const rows = [
      { order_date: "2025-12-31", orders: 1 },
      { order_date: "2026-01-01", orders: 4 },
    ];
    renderWithRegistry(<CalendarHeatmap {...PROPS} renderer="svg" />, {
      db: dbWith(rows),
      blocks: [DAILY_ORDERS],
    });

    const option = await appliedOption<CalendarOptionProbe>(document, 15000);
    expect(option.calendar?.map((entry) => entry.range)).toEqual([
      "2025",
      "2026",
    ]);
    expect(option.series?.[1]?.data).toEqual([["2026-01-01", 4]]);
  });

  it("wraps the fence with the declared filter's bound predicate", async () => {
    const db = new FakeDuckDb();
    db.rowsWhen = (sql) =>
      sql.includes('where "channel" = ?')
        ? DAILY_ROWS.filter((row) => row.channel === "Marketplace")
        : DAILY_ROWS;
    renderWithRegistry(
      <CalendarHeatmap {...PROPS} filters="channel" renderer="svg" />,
      { db, blocks: [DAILY_ORDERS], url: "?channel=Marketplace" },
    );

    const option = await appliedOption<CalendarOptionProbe>(document, 15000);
    expect(option.series?.[0]?.data).toEqual([
      ["2026-07-09", 8],
      ["2026-07-10", 6],
      ["2026-07-15", 9],
      ["2026-07-21", 3],
    ]);
    expect(db.queries).toContainEqual({
      sql: 'select * from (select order_date, channel, orders from daily_orders) where "channel" = ?',
      params: ["Marketplace"],
    });
  });

  it("alerts when data names no registered fence", async () => {
    renderWithRegistry(
      <CalendarHeatmap data="ghost" date="order_date" value="orders" />,
      { db: dbWith(DAILY_ROWS), blocks: [DAILY_ORDERS] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("ghost");
  });

  it("shows the loading pulse at chart height while the query is in flight", async () => {
    await expectPendingPulse(
      <CalendarHeatmap
        data="orders"
        date="order_date"
        value="orders"
        height={180}
      />,
      180,
    );
  });

  it("surfaces a query failure as a named alert", async () => {
    renderWithRegistry(<CalendarHeatmap {...PROPS} />, {
      db: FakeDuckDb.failing("Catalog Error: Table daily does not exist"),
      blocks: [DAILY_ORDERS],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Table daily does not exist",
    );
    noChart();
  });

  it("shows the empty face when the query returns no rows", async () => {
    renderWithRegistry(<CalendarHeatmap {...PROPS} />, {
      db: dbWith([]),
      blocks: [DAILY_ORDERS],
    });
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("shows the empty face when no row carries a usable day or value", async () => {
    const rows = [
      { order_date: null, orders: 1 },
      { order_date: "not a date", orders: 2 },
      { order_date: "2026-07-06", orders: "many" },
    ];
    renderWithRegistry(<CalendarHeatmap {...PROPS} />, {
      db: dbWith(rows),
      blocks: [DAILY_ORDERS],
    });
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("alerts on each bound-column miss — date and value", async () => {
    for (const prop of ["date", "value"] as const) {
      renderWithRegistry(
        <CalendarHeatmap {...PROPS} {...{ [prop]: "nope" }} />,
        { db: dbWith(DAILY_ROWS), blocks: [DAILY_ORDERS] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent("order_date");
      cleanup();
    }
  });

  it("alerts on an unknown fmt code", async () => {
    renderWithRegistry(<CalendarHeatmap {...PROPS} valueFmt="bogus" />, {
      db: dbWith(DAILY_ROWS),
      blocks: [DAILY_ORDERS],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("takes no select prop — a calendar publishes no selection gesture", () => {
    expectTypeOf<CalendarHeatmapProps>().not.toHaveProperty("select");
  });
});
