import { cleanup, screen } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { renderWithRegistry } from "../value/registry-harness";
import {
  COMBO_MEASURES,
  QUARTER_MARGIN,
  QUARTER_ROWS,
  type ComboOptionProbe,
} from "./combo-chart.fixture";
import { ComboChart } from "./combo-chart";
import {
  appliedOption,
  dbWith,
  expectPendingPulse,
  readyHost,
} from "./series-chart.fixture";
import type { ComboChartProps } from "./types";

const BINDINGS = { x: "quarter", measures: COMBO_MEASURES } as const;

function noChart(): void {
  expect(document.querySelector("[data-echarts-theme]")).toBeNull();
}

describe("<ComboChart>", () => {
  it("draws one series per measure with the right axis on the second value axis", async () => {
    renderWithRegistry(
      <ComboChart data="quarterly_margin" {...BINDINGS} renderer="svg" />,
      { db: dbWith(QUARTER_ROWS), blocks: [QUARTER_MARGIN] },
    );

    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute(
      "aria-label",
      "combo chart of revenue, margin by quarter, margin on the second axis",
    );
    const option = await appliedOption<ComboOptionProbe>(document, 15000);
    // The binding the component owns: each declared measure becomes its own
    // mark on the axis its descriptor names; the projections are T7a's.
    expect(
      option.series?.map(
        (series) => `${series.name}:${series.type}:${series.yAxisIndex}`,
      ),
    ).toEqual(["revenue:bar:0", "margin:line:1"]);
    expect(option.series?.[1]?.data?.[0]).toEqual(["Q1", 0.32]);
    expect(option.yAxis).toHaveLength(2);
    expect(option.yAxis?.[1]?.position).toBe("right");
    expect(option.legend).toHaveLength(1);
  });

  it("wraps the fence with the declared filter's bound predicate", async () => {
    const db = new FakeDuckDb();
    db.rowsWhen = (sql) =>
      sql.includes('where "quarter" = ?')
        ? QUARTER_ROWS.filter((row) => row.quarter === "Q2")
        : QUARTER_ROWS;
    renderWithRegistry(
      <ComboChart
        data="quarterly_margin"
        {...BINDINGS}
        filters="quarter"
        renderer="svg"
      />,
      { db, blocks: [QUARTER_MARGIN], url: "?quarter=Q2" },
    );

    const option = await appliedOption<ComboOptionProbe>(document, 15000);
    expect(option.series?.[0]?.data).toHaveLength(1);
    expect(db.queries).toContainEqual({
      sql: `select * from (${QUARTER_MARGIN.sql}) where "quarter" = ?`,
      params: ["Q2"],
    });
  });

  it("alerts when data names no registered fence", async () => {
    renderWithRegistry(<ComboChart data="ghost" {...BINDINGS} />, {
      db: dbWith(QUARTER_ROWS),
      blocks: [QUARTER_MARGIN],
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ghost");
  });

  it("shows the loading pulse at chart height while the query is in flight", async () => {
    await expectPendingPulse(
      <ComboChart data="orders" {...BINDINGS} height={180} />,
      180,
    );
  });

  it("surfaces a query failure as a named alert", async () => {
    renderWithRegistry(<ComboChart data="quarterly_margin" {...BINDINGS} />, {
      db: FakeDuckDb.failing("Catalog Error: Table quarters does not exist"),
      blocks: [QUARTER_MARGIN],
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Table quarters does not exist");
    noChart();
  });

  it("shows the empty face when the query returns no rows", async () => {
    renderWithRegistry(<ComboChart data="quarterly_margin" {...BINDINGS} />, {
      db: dbWith([]),
      blocks: [QUARTER_MARGIN],
    });
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    noChart();
  });

  it("alerts on each bound-column miss — the x and every measure", async () => {
    const broken = [
      { x: "nope" },
      { measures: [{ y: "nope", mark: "bar" }] },
      {
        measures: [
          { y: "revenue", mark: "bar" },
          { y: "nope", mark: "line" },
        ],
      },
    ] as const;
    for (const overrides of broken) {
      renderWithRegistry(
        <ComboChart data="quarterly_margin" {...BINDINGS} {...overrides} />,
        { db: dbWith(QUARTER_ROWS), blocks: [QUARTER_MARGIN] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent("quarter, revenue, margin, orders");
      cleanup();
    }
  });

  it("alerts on an unknown x fmt code", async () => {
    renderWithRegistry(
      <ComboChart data="quarterly_margin" {...BINDINGS} xFmt="bogus" />,
      { db: dbWith(QUARTER_ROWS), blocks: [QUARTER_MARGIN] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("alerts on an unknown measure fmt code", async () => {
    renderWithRegistry(
      <ComboChart
        data="quarterly_margin"
        {...BINDINGS}
        measures={[{ y: "revenue", mark: "bar", fmt: "bogus" }]}
      />,
      { db: dbWith(QUARTER_ROWS), blocks: [QUARTER_MARGIN] },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("takes the cross-filter gestures the shared x supports", () => {
    expectTypeOf<ComboChartProps["select"]>().toEqualTypeOf<
      "crossfilter" | undefined
    >();
  });
});
