import { cleanup, screen, within } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { renderWithRegistry } from "../value/registry-harness";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import {
  appliedOption,
  dbWith,
  expectPendingPulse,
  readyHost,
} from "./series-chart.fixture";
import { WaterfallChart } from "./waterfall-chart";
import {
  BRIDGE_ROWS,
  REVENUE_BRIDGE,
  RISING_BRIDGE_ROWS,
  type WaterfallOptionProbe,
} from "./waterfall-chart.fixture";
import type { WaterfallChartProps } from "./types";

const BINDINGS = {
  x: "stage",
  y: "amount",
  barType: "kind",
} as const;

function noChart(): void {
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}

/** The key row under the plot, once the chart has drawn. */
async function keyItems(): Promise<HTMLElement[]> {
  const list = await screen.findByRole("list");
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item as HTMLElement);
}

describe("<WaterfallChart>", () => {
  it("draws the named fence's rows as one custom series of running totals", async () => {
    renderWithRegistry(
      <WaterfallChart
        data="revenue_bridge"
        {...BINDINGS}
        totalLabel="Q2 revenue"
        renderer="svg"
      />,
      { db: dbWith(BRIDGE_ROWS), blocks: [REVENUE_BRIDGE] },
    );

    // The svg `finished` paint is jsdom's slowest chart path — under a
    // shared suite run the default wait starves, so this test takes a
    // longer leash than the transform assertions need.
    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute(
      "aria-label",
      "waterfall chart of amount by stage",
    );
    const option = await appliedOption<WaterfallOptionProbe>(document);
    const series = option.series?.[0];
    expect(series?.type).toBe("custom");
    // [x, start, end] — the opening total stands on zero, the moves thread
    // the running total, and each bar ends where the next one starts.
    expect(series?.data?.[0]).toEqual(["Q1 revenue", 0, 1_200_000]);
    expect(series?.data?.[1]).toEqual(["New customers", 1_200_000, 1_464_000]);
    expect(series?.data).toHaveLength(BRIDGE_ROWS.length + 1);
    // The chart appends the closing bar: the four moves land on 1,464,000.
    expect(series?.data?.at(-1)).toEqual(["Q2 revenue", 0, 1_464_000]);
  });

  it("names the kinds it drew in a key row under the plot, in kind order", async () => {
    renderWithRegistry(
      <WaterfallChart
        data="revenue_bridge"
        {...BINDINGS}
        totalLabel="Q2 revenue"
        renderer="svg"
      />,
      { db: dbWith(BRIDGE_ROWS), blocks: [REVENUE_BRIDGE] },
    );

    const items = await keyItems();
    expect(items.map((item) => item.textContent)).toEqual([
      "Increase",
      "Decrease",
      "Total",
    ]);
    // The swatch paints the token the bars paint, so the key and the plot
    // cannot disagree after a theme flip.
    expect(items[0]?.querySelector("[aria-hidden]") as HTMLElement).toHaveStyle(
      { backgroundColor: LIGHT_CHART_TOKENS.positive },
    );
    expect(items[1]?.querySelector("[aria-hidden]") as HTMLElement).toHaveStyle(
      { backgroundColor: LIGHT_CHART_TOKENS.negative },
    );
    expect(items[2]?.querySelector("[aria-hidden]") as HTMLElement).toHaveStyle(
      { backgroundColor: LIGHT_CHART_TOKENS.series[0] },
    );
  });

  it("drops a kind the bridge never drew from the key row", async () => {
    renderWithRegistry(
      <WaterfallChart data="revenue_bridge" {...BINDINGS} renderer="svg" />,
      { db: dbWith(RISING_BRIDGE_ROWS), blocks: [REVENUE_BRIDGE] },
    );

    const items = await keyItems();
    expect(items.map((item) => item.textContent)).toEqual([
      "Increase",
      "Total",
    ]);
  });

  it("wraps the fence with the declared filter's bound predicate", async () => {
    const db = new FakeDuckDb();
    db.rowsWhen = (sql) =>
      sql.includes('where "desk" = ?') ? BRIDGE_ROWS.slice(0, 2) : BRIDGE_ROWS;
    renderWithRegistry(
      <WaterfallChart
        data="revenue_bridge"
        {...BINDINGS}
        filters="desk"
        renderer="svg"
      />,
      { db, blocks: [REVENUE_BRIDGE], url: "?desk=Equities" },
    );

    const option = await appliedOption<WaterfallOptionProbe>(document, 15000);
    // Two rows plus the closing total the chart appends itself.
    expect(option.series?.[0]?.data).toHaveLength(3);
    expect(db.queries).toContainEqual({
      sql: `select * from (${REVENUE_BRIDGE.sql}) where "desk" = ?`,
      params: ["Equities"],
    });
  });

  it("alerts when data names no registered fence", async () => {
    renderWithRegistry(<WaterfallChart data="ghost" {...BINDINGS} />, {
      db: dbWith(BRIDGE_ROWS),
      blocks: [REVENUE_BRIDGE],
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ghost");
  });

  it("shows the loading pulse at chart height while the query is in flight", async () => {
    // `expectPendingPulse` holds the `orders` fence in flight; the bindings
    // never resolve, so only the host height is under test here.
    await expectPendingPulse(
      <WaterfallChart data="orders" {...BINDINGS} height={180} />,
      180,
    );
  });

  it("surfaces a query failure as a named alert", async () => {
    renderWithRegistry(<WaterfallChart data="revenue_bridge" {...BINDINGS} />, {
      db: FakeDuckDb.failing("Catalog Error: Table bridge does not exist"),
      blocks: [REVENUE_BRIDGE],
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Table bridge does not exist");
    noChart();
  });

  it("shows the empty face and no key row when the query returns no rows", async () => {
    renderWithRegistry(<WaterfallChart data="revenue_bridge" {...BINDINGS} />, {
      db: dbWith([]),
      blocks: [REVENUE_BRIDGE],
    });
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    // A key naming Increase / Decrease / Total over an empty plot would
    // claim kinds the chart is not showing.
    expect(screen.queryByRole("list")).toBeNull();
    noChart();
  });

  it("alerts on each bound-column miss — x, y and the kind marker", async () => {
    const binds = { x: "stage", y: "amount", barType: "kind" };
    for (const prop of Object.keys(binds)) {
      renderWithRegistry(
        <WaterfallChart
          data="revenue_bridge"
          {...BINDINGS}
          {...{ [prop]: "nope" }}
        />,
        { db: dbWith(BRIDGE_ROWS), blocks: [REVENUE_BRIDGE] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent("bridge_order, stage, amount, kind");
      cleanup();
    }
  });

  it("alerts on an unknown y fmt code", async () => {
    renderWithRegistry(
      <WaterfallChart data="revenue_bridge" {...BINDINGS} yFmt="bogus" />,
      { db: dbWith(BRIDGE_ROWS), blocks: [REVENUE_BRIDGE] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("alerts on an unknown x fmt code", async () => {
    renderWithRegistry(
      <WaterfallChart data="revenue_bridge" {...BINDINGS} xFmt="bogus" />,
      { db: dbWith(BRIDGE_ROWS), blocks: [REVENUE_BRIDGE] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("takes no select prop — a waterfall bar publishes no selection gesture", () => {
    expectTypeOf<WaterfallChartProps>().not.toHaveProperty("select");
  });
});
