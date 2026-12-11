import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { describe, expect, expectTypeOf, it } from "vitest";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { renderWithRegistry } from "../value/registry-harness";
import { ChannelRows } from "./category-share-chart.fixture";
import {
  dbRadial,
  polygonColour,
  polygonNames,
  RADIAL_BINDINGS,
  RADIAL_STAGE_CATEGORIES,
  RADIAL_STAGE_ROWS,
  RADIAL_STAGES,
  type RadarOptionProbe,
} from "./radial-chart.fixture";
import { RadarChart } from "./radar-chart";
import {
  OPTS,
  appliedOption,
  dbWith,
  legendToggle,
  readyHost,
} from "./series-chart.fixture";
import type { RadarChartProps } from "./types";

/** The bindings every radar test here shares. */
const RADAR_PROPS = { ...RADIAL_BINDINGS };

describe("<RadarChart>", () => {
  it("draws one indicator per stage and one polygon per channel", async () => {
    renderWithRegistry(
      <RadarChart {...RADAR_PROPS} series="channel" renderer="svg" />,
      { db: dbWith(RADIAL_STAGE_ROWS), blocks: [RADIAL_STAGES] },
    );

    const host = await readyHost(document, 15000);
    await waitFor(() =>
      expect(host).toHaveAttribute(
        "aria-label",
        "radar chart of sessions by stage, split by channel",
      ),
    );
    const option = await appliedOption<RadarOptionProbe>(document, 15000);
    expect(
      option.radar?.[0]?.indicator?.map((indicator) => indicator.name),
    ).toEqual([...RADIAL_STAGE_CATEGORIES]);
    expect(option.series?.[0]?.type).toBe("radar");
    expect(polygonNames(option)).toEqual(["Direct", "Marketplace", "Partner"]);
    expect(option.series?.[0]?.data?.[0]?.value).toEqual([
      4200, 1800, 720, 420,
    ]);
    // A split chart has something to toggle, so the legend shows by default.
    expect(option.legend).toHaveLength(1);
  });

  it("alerts on each bound-column miss — category, value or series", async () => {
    for (const column of ["category", "value", "series"] as const) {
      renderWithRegistry(
        <RadarChart
          {...RADAR_PROPS}
          series="channel"
          {...{ [column]: "nope" }}
        />,
        { db: dbWith(RADIAL_STAGE_ROWS), blocks: [RADIAL_STAGES] },
      );
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent('"nope"');
      expect(alert).toHaveTextContent("channel");
      cleanup();
    }
  });

  it("shows the empty face when the query returns no rows", async () => {
    renderWithRegistry(<RadarChart {...RADAR_PROPS} />, {
      db: dbWith([]),
      blocks: [RADIAL_STAGES],
    });
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    expect(document.querySelector("[data-echarts-theme]")).toBeNull();
  });

  it("alerts on an unknown fmt code", async () => {
    renderWithRegistry(<RadarChart {...RADAR_PROPS} valueFmt="bogus" />, {
      db: dbWith(RADIAL_STAGE_ROWS),
      blocks: [RADIAL_STAGES],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent('fmt="bogus"');
  });

  it("publishes the enabled channels on a legend toggle, hiding natively", async () => {
    renderWithRegistry(
      <>
        <RadarChart
          {...RADAR_PROPS}
          series="channel"
          filters="channel"
          select="crossfilter"
          renderer="svg"
        />
        <ChannelRows />
      </>,
      {
        db: dbRadial(),
        blocks: [RADIAL_STAGES, OPTS],
        port: new FakeFilterUrlPort(""),
      },
    );
    const host = await readyHost(document, 15000);
    const consumer = screen.getByTestId("channel-rows");
    await waitFor(() => expect(consumer).toHaveTextContent("3"));

    act(() => legendToggle(host, "Marketplace"));

    // `channel IN ('Direct', 'Partner')` narrows the consumer; the
    // publisher's own clause skips it — every polygon and the disabled
    // legend entry hold.
    await waitFor(() => expect(consumer).toHaveTextContent("2"));
    const option = await appliedOption<RadarOptionProbe>(document, 15000);
    expect(polygonNames(option)).toEqual(["Direct", "Marketplace", "Partner"]);
    expect(option.legend?.[0]?.selected?.Marketplace).toBe(false);

    act(() => legendToggle(host, "Marketplace"));
    await waitFor(() => expect(consumer).toHaveTextContent("3"));
    expect(
      (await appliedOption<RadarOptionProbe>(document, 15000)).legend?.[0]
        ?.selected?.Marketplace,
    ).toBe(true);
  });

  it("keeps a channel's colour when a filter narrows the rows", async () => {
    renderWithRegistry(
      <RadarChart {...RADAR_PROPS} series="channel" renderer="svg" />,
      { db: dbWith(RADIAL_STAGE_ROWS), blocks: [RADIAL_STAGES] },
    );
    const whole = await appliedOption<RadarOptionProbe>(document, 15000);
    const marketplaceColour = polygonColour(whole, "Marketplace");
    expect(marketplaceColour).toBeDefined();
    cleanup();

    const filtered = FakeDuckDb.withRowsWhen(RADIAL_STAGE_ROWS, (sql) =>
      sql.includes('where "channel" = ?')
        ? RADIAL_STAGE_ROWS.filter((row) => row.channel === "Marketplace")
        : null,
    );
    renderWithRegistry(
      <RadarChart
        {...RADAR_PROPS}
        series="channel"
        filters="channel"
        renderer="svg"
      />,
      {
        db: filtered,
        blocks: [RADIAL_STAGES],
        url: "?channel=Marketplace",
      },
    );
    const narrowed = await appliedOption<RadarOptionProbe>(document, 15000);
    expect(polygonNames(narrowed)).toEqual(["Marketplace"]);
    // The domain model — the fence's unfiltered rows — keeps the name on
    // the slot it owns, rather than repainting it as the first series.
    expect(polygonColour(narrowed, "Marketplace")).toBe(marketplaceColour);
  });

  it("takes select for the legend only", () => {
    expectTypeOf<RadarChartProps>().toHaveProperty("select");
  });
});
