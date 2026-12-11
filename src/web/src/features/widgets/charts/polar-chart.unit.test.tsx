import { describe, expect, it } from "vitest";
import { renderWithRegistry } from "../value/registry-harness";
import {
  barColour,
  barNames,
  RADIAL_BINDINGS,
  RADIAL_STAGE_CATEGORIES,
  RADIAL_STAGE_ROWS,
  RADIAL_STAGES,
  type PolarOptionProbe,
} from "./radial-chart.fixture";
import { PolarChart } from "./polar-chart";
import {
  describeRadialChartFaces,
  readyRadialChart,
} from "./radial-chart-suite.fixture";
import { appliedOption, dbWith } from "./series-chart.fixture";

/** The bindings every polar test here shares. */
const POLAR_PROPS = { ...RADIAL_BINDINGS };

describe("<PolarChart>", () => {
  it("draws one angle per stage and one stacked bar series per channel", async () => {
    renderWithRegistry(
      <PolarChart {...POLAR_PROPS} series="channel" renderer="svg" />,
      { db: dbWith(RADIAL_STAGE_ROWS), blocks: [RADIAL_STAGES] },
    );

    await readyRadialChart(
      document,
      "polar chart of sessions by stage, split by channel",
    );
    const option = await appliedOption<PolarOptionProbe>(document, 15000);
    expect(option.angleAxis?.[0]?.data).toEqual([...RADIAL_STAGE_CATEGORIES]);
    expect(option.series?.map((series) => series.type)).toEqual([
      "bar",
      "bar",
      "bar",
    ]);
    expect(option.series?.map((series) => series.coordinateSystem)).toEqual([
      "polar",
      "polar",
      "polar",
    ]);
    expect(barNames(option)).toEqual(["Direct", "Marketplace", "Partner"]);
    expect(option.series?.[0]?.data).toEqual([4200, 1800, 720, 420]);
    // A series-bound ring stacks by default, so a channel's stages read as
    // one segment of the ring.
    expect(option.series?.map((series) => series.stack)).toEqual([
      "total",
      "total",
      "total",
    ]);
    // A split chart has something to toggle, so the legend shows by default.
    expect(option.legend).toHaveLength(1);
  });
});

describeRadialChartFaces({
  name: "<PolarChart> faces",
  Chart: PolarChart,
  props: POLAR_PROPS,
  splitProps: { ...POLAR_PROPS, series: "channel" },
  names: barNames,
  colour: barColour,
});
