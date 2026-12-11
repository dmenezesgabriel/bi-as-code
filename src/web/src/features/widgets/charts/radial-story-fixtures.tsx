import type { ComponentType, ReactElement } from "react";
import { expect } from "storybook/test";
import {
  withFilteredData,
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { Table } from "../table/table";
import { legendCrossfilterPlay } from "./category-share-chart.fixture";
import {
  dbRadial,
  RADIAL_STAGE_ROWS,
  RADIAL_STAGES,
} from "./radial-chart.fixture";
import { OPTS, appliedOption } from "./series-chart.fixture";
import type { RadialChartProps } from "./types";

/**
 * The scenes `<RadarChart>` and `<PolarChart>` share: the cross-filter scene
 * (the chart plus a `filters="channel"` consumer), the filtered scene and
 * the play each filtered story asserts.
 */

/** The chart and a `filters="channel"` consumer over one shared registry. */
const RADIAL_CROSSFILTER_DATA = [
  withQueryData([RADIAL_STAGES, OPTS], dbRadial()),
  withPageFilters(new FakeFilterUrlPort("")),
];

/** A page filter narrowing the fence to `channel = 'Marketplace'`. */
export const RADIAL_FILTERED_DATA = [
  withFilteredData(
    [RADIAL_STAGES],
    RADIAL_STAGE_ROWS,
    "channel",
    "Marketplace",
  ),
];

/** The play a `seriesColors` story asserts: the named mark and no other. */
export function expectSeriesColour<O>(
  colour: (option: O, name: string) => string | undefined,
): ({ canvasElement }: { canvasElement: HTMLElement }) => Promise<void> {
  return async ({ canvasElement }) => {
    const option = await appliedOption<O>(canvasElement);
    expect(colour(option, "Marketplace")).toBe("#d55e00");
    expect(colour(option, "Direct")).not.toBe("#d55e00");
  };
}

/** The play a `filters`-narrowed radial story asserts: one name left. */
export function expectFilteredRadialNames<O>(
  names: (option: O) => readonly (string | undefined)[],
): ({ canvasElement }: { canvasElement: HTMLElement }) => Promise<void> {
  return async ({ canvasElement }) => {
    const option = await appliedOption<O>(canvasElement);
    expect(names(option)).toEqual(["Marketplace"]);
  };
}

/**
 * The `select="crossfilter"` story both radial charts document: toggling a
 * legend entry publishes the remaining channels, the consumer table narrows
 * while the chart keeps every drawn name.
 */
export function radialCrossfilterStory(
  Chart: ComponentType<RadialChartProps>,
  publisherSlices: number,
): {
  args: Pick<RadialChartProps, "series" | "filters" | "select">;
  decorators: typeof RADIAL_CROSSFILTER_DATA;
  render: (args: RadialChartProps) => ReactElement;
  play: ReturnType<typeof legendCrossfilterPlay>;
} {
  return {
    args: { series: "channel", filters: "channel", select: "crossfilter" },
    decorators: RADIAL_CROSSFILTER_DATA,
    render: (args) => (
      <>
        <Chart {...args} />
        <Table data="opts" filters="channel" />
      </>
    ),
    play: legendCrossfilterPlay(publisherSlices, 3, "Marketplace"),
  };
}
