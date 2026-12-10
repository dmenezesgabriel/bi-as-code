import { cleanup } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { renderWithRegistry } from "../value/registry-harness";
import {
  DROPPED_TREEMAP_ROWS,
  SESSION_FLOW,
  SESSION_FLOW_ROWS,
  SESSION_STAGES,
  type TreemapOptionProbe,
} from "./treemap-sankey-chart.fixture";
import {
  expectColumnsMissed,
  expectEmptyResult,
} from "./treemap-sankey-bindings.fixture";
import { appliedOption, dbWith, readyHost } from "./series-chart.fixture";
import { Treemap } from "./treemap";
import type { TreemapChartProps } from "./types";

/** The bindings every treemap test here shares. */
const TREEMAP_PROPS = {
  data: "session_flow",
  category: "stage",
  value: "sessions",
};

describe("<Treemap>", () => {
  it("draws the named query's rows as one flat level of rectangles", async () => {
    renderWithRegistry(
      <Treemap
        data="session_flow"
        category="stage"
        value="sessions"
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );

    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute(
      "aria-label",
      "treemap chart of sessions by stage",
    );
    const option = await appliedOption<TreemapOptionProbe>(document, 15000);
    const series = option.series?.[0];
    expect(series?.type).toBe("treemap");
    // A report page scrolls, it does not drill: no zoom, no breadcrumb.
    expect(series?.roam).toBe(false);
    expect(series?.nodeClick).toBe(false);
    expect(series?.breadcrumb?.show).toBe(false);
    // A flat tree has no parent band to name.
    expect(series?.upperLabel?.show).toBeFalsy();
    expect(series?.data).toHaveLength(SESSION_FLOW_ROWS.length);
    expect(series?.data?.map((leaf) => leaf.name)).toEqual(
      SESSION_FLOW_ROWS.map((row) => String(row.stage)),
    );
  });

  it("bands the rectangles under their first-appearing group", async () => {
    renderWithRegistry(
      <Treemap
        data="session_flow"
        category="stage"
        value="sessions"
        group="channel"
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );

    const host = await readyHost(document, 15000);
    expect(host).toHaveAttribute(
      "aria-label",
      "treemap chart of sessions by stage, grouped by channel",
    );
    const option = await appliedOption<TreemapOptionProbe>(document, 15000);
    const series = option.series?.[0];
    expect(series?.upperLabel?.show).toBe(true);
    expect(series?.data?.map((band) => band.name)).toEqual([
      "Direct",
      "Marketplace",
      "Partner",
    ]);
    // A parent band is sized by the exact sum of the rectangles under it.
    expect(series?.data?.map((band) => band.value)).toEqual([7620, 5810, 2600]);
    expect(series?.data?.map((band) => band.children)).toHaveLength(3);
    expect(series?.data?.[0]?.children?.map((leaf) => leaf.name)).toEqual(
      SESSION_STAGES,
    );
  });

  it("names a rectangle alone until labels adds its measure", async () => {
    renderWithRegistry(
      <Treemap
        data="session_flow"
        category="stage"
        value="sessions"
        valueFmt="num0"
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );
    const bare = await appliedOption<TreemapOptionProbe>(document, 15000);
    const bareFormat = bare.series?.[0]?.label?.formatter;
    expect(bareFormat?.({ name: "Purchased", value: 4200 })).toBe("Purchased");

    cleanup();
    renderWithRegistry(
      <Treemap
        data="session_flow"
        category="stage"
        value="sessions"
        valueFmt="num0"
        labels={true}
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );
    const labelled = await appliedOption<TreemapOptionProbe>(document, 15000);
    const format = labelled.series?.[0]?.label?.formatter;
    expect(format?.({ name: "Purchased", value: 4200 })).toBe(
      "Purchased\n4,200",
    );
  });

  it("repaints a rectangle named in seriesColors", async () => {
    renderWithRegistry(
      <Treemap
        data="session_flow"
        category="stage"
        value="sessions"
        seriesColors={{ Purchased: "#d55e00" }}
        renderer="svg"
      />,
      { db: dbWith(SESSION_FLOW_ROWS), blocks: [SESSION_FLOW] },
    );
    const option = await appliedOption<TreemapOptionProbe>(document, 15000);
    const painted = option.series?.[0]?.data?.find(
      (leaf) => leaf.name === "Purchased",
    );
    expect(painted?.itemStyle?.color).toBe("#d55e00");
  });

  it("shows the empty face when the query returns no rows", async () => {
    await expectEmptyResult(Treemap, TREEMAP_PROPS, []);
  });

  it("shows the empty face when every rectangle is dropped", async () => {
    await expectEmptyResult(Treemap, TREEMAP_PROPS, DROPPED_TREEMAP_ROWS);
  });

  it("alerts on each bound-column miss — category, value or group", async () => {
    const bound = {
      data: "session_flow",
      category: "stage",
      value: "sessions",
      group: "channel",
    };
    await expectColumnsMissed(Treemap, bound, ["category", "value", "group"]);
  });

  it("takes no select — a rectangle carries a name, not a tuple point", () => {
    expectTypeOf<TreemapChartProps>().not.toHaveProperty("select");
  });
});
