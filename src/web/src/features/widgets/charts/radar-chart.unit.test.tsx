import { describe, expect, it } from "vitest";
import { renderWithRegistry } from "../value/registry-harness";
import {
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
  describeRadialChartFaces,
  readyRadialChart,
} from "./radial-chart-suite.fixture";
import { appliedOption, dbWith } from "./series-chart.fixture";

/** The bindings every radar test here shares. */
const RADAR_PROPS = { ...RADIAL_BINDINGS };

describe("<RadarChart>", () => {
  it("draws one indicator per stage and one polygon per channel", async () => {
    renderWithRegistry(
      <RadarChart {...RADAR_PROPS} series="channel" renderer="svg" />,
      { db: dbWith(RADIAL_STAGE_ROWS), blocks: [RADIAL_STAGES] },
    );

    await readyRadialChart(
      document,
      "radar chart of sessions by stage, split by channel",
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
});

describeRadialChartFaces({
  name: "<RadarChart> faces",
  Chart: RadarChart,
  props: RADAR_PROPS,
  splitProps: { ...RADAR_PROPS, series: "channel" },
  names: polygonNames,
  colour: polygonColour,
});
