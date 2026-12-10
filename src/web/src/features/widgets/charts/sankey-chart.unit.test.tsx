import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { renderWithRegistry } from "../value/registry-harness";
import {
  DROPPED_FLOW_ROWS,
  SESSION_FLOW,
  SESSION_FLOW_ROWS,
  type SankeyOptionProbe,
} from "./treemap-sankey-chart.fixture";
import {
  expectColumnsMissed,
  expectEmptyResult,
} from "./treemap-sankey-bindings.fixture";
import { appliedOption, dbWith, readyHost } from "./series-chart.fixture";
import { SankeyChart } from "./sankey-chart";
import type { SankeyChartProps } from "./types";

/** The bindings every sankey test here shares. */
const FLOW_PROPS = {
  data: "session_flow",
  source: "channel",
  target: "stage",
  value: "sessions",
};

describe("<SankeyChart>", () => {
  // jsdom reports no layout; the sankey's view coordinate system inverts its
  // transform, which a zero-width box makes singular. Give every host a box.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  });

  it("draws the named query's rows as a flow from source to target", async () => {
    renderWithRegistry(
      <SankeyChart
        data="session_flow"
        source="channel"
        target="stage"
        value="sessions"
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );

    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute(
      "aria-label",
      "sankey chart of sessions from channel to stage",
    );
    const option = await appliedOption<SankeyOptionProbe>(document, 15000);
    const series = option.series?.[0];
    expect(series?.type).toBe("sankey");
    // `layoutIterations: 0` keeps the fence's row order as the node order.
    expect(series?.layoutIterations).toBe(0);
    // One node per distinct endpoint, each row's source registered first.
    expect(series?.data?.map((node) => node.name)).toEqual([
      "Direct",
      "Visited site",
      "Viewed a product",
      "Added to cart",
      "Purchased",
      "Marketplace",
      "Partner",
    ]);
    // One link per retained row, in the fence's order.
    expect(series?.links).toHaveLength(SESSION_FLOW_ROWS.length);
    expect(series?.links?.[0]).toMatchObject({
      source: "Direct",
      target: "Visited site",
      value: 4200,
    });
  });

  it("labels every edge and formats the flow with valueFmt", async () => {
    renderWithRegistry(
      <SankeyChart
        data="session_flow"
        source="channel"
        target="stage"
        value="sessions"
        valueFmt="num0"
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );
    const option = await appliedOption<SankeyOptionProbe>(document, 15000);
    const edgeLabel = option.series?.[0]?.edgeLabel;
    expect(edgeLabel?.show).toBe(true);
    expect(
      edgeLabel?.formatter?.({ data: { value: 4200, source: "Direct" } }),
    ).toBe("4,200");
  });

  it("repaints a node named in seriesColors", async () => {
    renderWithRegistry(
      <SankeyChart
        data="session_flow"
        source="channel"
        target="stage"
        value="sessions"
        seriesColors={{ Marketplace: "#d55e00" }}
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );
    const option = await appliedOption<SankeyOptionProbe>(document, 15000);
    const painted = option.series?.[0]?.data?.find(
      (node) => node.name === "Marketplace",
    );
    expect(painted?.itemStyle?.color).toBe("#d55e00");
  });

  it("shows the empty face when the query returns no rows", async () => {
    await expectEmptyResult(SankeyChart, FLOW_PROPS, []);
  });

  it("shows the empty face when every flow is dropped", async () => {
    await expectEmptyResult(SankeyChart, FLOW_PROPS, DROPPED_FLOW_ROWS);
  });

  it("alerts on each bound-column miss — source, target or value", async () => {
    await expectColumnsMissed(
      SankeyChart,
      {
        data: "session_flow",
        source: "channel",
        target: "stage",
        value: "sessions",
      },
      ["source", "target", "value"],
    );
  });

  it("takes no select — a node carries a name, not a tuple point", () => {
    expectTypeOf<SankeyChartProps>().not.toHaveProperty("select");
  });
});
