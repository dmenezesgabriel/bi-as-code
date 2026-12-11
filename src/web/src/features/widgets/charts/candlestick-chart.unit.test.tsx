import { cleanup, screen } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { renderWithRegistry } from "../value/registry-harness";
import {
  CandlestickOptionProbe,
  PRICE_ROWS,
  SHARE_PRICE,
} from "./candlestick-chart.fixture";
import { CandlestickChart } from "./candlestick-chart";
import {
  appliedOption,
  dbWith,
  expectPendingPulse,
  readyHost,
} from "./series-chart.fixture";
import type { CandlestickChartProps } from "./types";

const BINDINGS = {
  x: "day",
  open: "open",
  high: "high",
  low: "low",
  close: "close",
  volume: "shares",
} as const;

function noChart(): void {
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}

describe("<CandlestickChart>", () => {
  it("renders the named query's rows as candles with their volume band", async () => {
    renderWithRegistry(
      <CandlestickChart data="share_price" {...BINDINGS} renderer="svg" />,
      { db: dbWith(PRICE_ROWS), blocks: [SHARE_PRICE] },
    );

    // The svg `finished` paint is jsdom's slowest chart path — under a
    // shared suite run the default wait starves, so this test takes a
    // longer leash than the transform assertions need.
    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute(
      "aria-label",
      "candlestick chart of open, high, low, close by day, with volume from shares",
    );
    const option = await appliedOption<CandlestickOptionProbe>(document);
    const candle = option.series?.[0];
    expect(candle?.type).toBe("candlestick");
    // [x, open, close, low, high] — echarts' tuple, the body between the wick.
    expect(candle?.data?.[0]).toEqual([
      PRICE_ROWS[0]?.day,
      96.2,
      98.8,
      95.1,
      99.4,
    ]);
    expect(candle?.data).toHaveLength(PRICE_ROWS.length);
    expect(candle?.yAxisIndex).toBe(0);
    expect(option.series?.[1]?.type).toBe("bar");
    expect(option.series?.[1]?.yAxisIndex).toBe(1);
    expect(option.series?.[1]?.data?.[0]).toEqual([
      PRICE_ROWS[0]?.day,
      4_820_000,
    ]);
    expect(option.yAxis).toHaveLength(2);
    expect(option.yAxis?.[0]?.scale).toBe(true);
    expect(option.yAxis?.[1]).toMatchObject({
      position: "right",
      max: 17_160_000,
    });
    expect(option.xAxis?.[0]?.type).toBe("time");
  });

  it("wraps the fence with the declared filter's bound predicate", async () => {
    const db = new FakeDuckDb();
    db.rowsWhen = (sql) =>
      sql.includes('where "desk" = ?')
        ? PRICE_ROWS.filter((row) => row.desk === "Equities").slice(0, 3)
        : PRICE_ROWS;
    renderWithRegistry(
      <CandlestickChart
        data="share_price"
        {...BINDINGS}
        filters="desk"
        renderer="svg"
      />,
      { db, blocks: [SHARE_PRICE], url: "?desk=Equities" },
    );

    const option = await appliedOption<CandlestickOptionProbe>(document, 15000);
    expect(option.series?.[0]?.data).toHaveLength(3);
    expect(db.queries).toContainEqual({
      sql: `select * from (${SHARE_PRICE.sql}) where "desk" = ?`,
      params: ["Equities"],
    });
  });

  it("alerts when data names no registered fence", async () => {
    renderWithRegistry(<CandlestickChart data="ghost" {...BINDINGS} />, {
      db: dbWith(PRICE_ROWS),
      blocks: [SHARE_PRICE],
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ghost");
  });

  it("shows the loading pulse at chart height while the query is in flight", async () => {
    await expectPendingPulse(
      <CandlestickChart data="orders" {...BINDINGS} height={180} />,
      180,
    );
  });

  it("surfaces a query failure as a named alert", async () => {
    renderWithRegistry(<CandlestickChart data="share_price" {...BINDINGS} />, {
      db: FakeDuckDb.failing("Catalog Error: Table prices does not exist"),
      blocks: [SHARE_PRICE],
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Table prices does not exist");
    noChart();
  });

  it("shows the empty face when the query returns no rows", async () => {
    renderWithRegistry(<CandlestickChart data="share_price" {...BINDINGS} />, {
      db: dbWith([]),
      blocks: [SHARE_PRICE],
    });
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("alerts on each bound-column miss — x and the four legs", async () => {
    const binds = {
      x: "day",
      open: "open",
      high: "high",
      low: "low",
      close: "close",
    };
    for (const prop of Object.keys(binds)) {
      renderWithRegistry(
        <CandlestickChart
          data="share_price"
          {...BINDINGS}
          {...{ [prop]: "nope" }}
        />,
        { db: dbWith(PRICE_ROWS), blocks: [SHARE_PRICE] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent(
        "day, open, high, low, close, shares, desk",
      );
      cleanup();
    }
  });

  it("alerts on an unknown fmt code", async () => {
    renderWithRegistry(
      <CandlestickChart data="share_price" {...BINDINGS} yFmt="bogus" />,
      { db: dbWith(PRICE_ROWS), blocks: [SHARE_PRICE] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("alerts on an unknown volume fmt code", async () => {
    renderWithRegistry(
      <CandlestickChart data="share_price" {...BINDINGS} volumeFmt="bogus" />,
      { db: dbWith(PRICE_ROWS), blocks: [SHARE_PRICE] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("takes no select prop — a candle publishes no selection gesture", () => {
    expectTypeOf<CandlestickChartProps>().not.toHaveProperty("select");
  });
});
