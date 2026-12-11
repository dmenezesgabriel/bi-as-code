import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withFilteredData,
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { Table } from "../table/table";
import { legendCrossfilterPlay } from "./category-share-chart.fixture";
import { RadarChart } from "./radar-chart";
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
import {
  RADIAL_DOC_STORIES,
  RADIAL_DATA,
} from "./radial-chart-doc-stories.fixture";
import {
  OPTS,
  appliedOption,
  readyHost,
  tooltipFormatter,
} from "./series-chart.fixture";
import type { RadarChartProps } from "./types";

/** The cross-filter scene: the chart and a `filters="channel"` consumer. */
const CROSSFILTER_DATA = [
  withQueryData([RADIAL_STAGES, OPTS], dbRadial()),
  withPageFilters(new FakeFilterUrlPort("")),
];

const meta = {
  title: "Widgets/Charts/RadarChart",
  component: RadarChart,
  args: { ...RADIAL_BINDINGS },
} satisfies Meta<RadarChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without `series` the measure draws one polygon, so there is no legend. */
export const OneSeries: Story = {
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "radar chart of sessions by stage",
    );
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    expect(option.radar?.[0]?.indicator?.map((i) => i.name)).toEqual([
      ...RADIAL_STAGE_CATEGORIES,
    ]);
    expect(polygonNames(option)).toEqual(["sessions"]);
    expect(option.legend ?? []).toHaveLength(0);
  },
};

/** `series="channel"` draws one polygon per channel and shows the legend. */
export const SplitBySeries: Story = {
  args: { series: "channel" },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "radar chart of sessions by stage, split by channel",
    );
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    expect(polygonNames(option)).toEqual(["Direct", "Marketplace", "Partner"]);
    expect(option.legend).toHaveLength(1);
  },
};

/** `shape="circle"` draws concentric rings instead of a polygon grid. */
export const CircleShape: Story = {
  args: { series: "channel", shape: "circle" },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    expect(option.radar?.[0]?.shape).toBe("circle");
  },
};

/** `fill={false}` leaves the polygons as open outlines. */
export const Unfilled: Story = {
  args: { series: "channel", fill: false },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    const filled = option.series?.[0]?.data?.filter(
      (datum) => datum.areaStyle !== undefined,
    );
    expect(filled ?? []).toHaveLength(0);
  },
};

/** `showValues` prints each vertex's formatted measure beside it. */
export const ValuesShown: Story = {
  args: { series: "channel", showValues: true, valueFmt: "num0" },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    const label = option.series?.[0]?.label;
    expect(label?.show).toBe(true);
    expect(label?.formatter?.({ value: 1234.4 })).toBe("1,234");
  },
};

/** `valueFmt` formats every measure the tooltip lists. */
export const ValueFormat: Story = {
  args: { series: "channel", valueFmt: "num0" },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })({
      name: "Direct",
      value: [4200, 1800, 720, 420],
    });
    expect(html).toContain("Visited: 4,200");
    expect(html).toContain("Paid: 420");
  },
};

/** `seriesColors` repaints the polygon it names; the rest keep the palette. */
export const SeriesColors: Story = {
  args: { series: "channel", seriesColors: { Marketplace: "#d55e00" } },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    expect(polygonColour(option, "Marketplace")).toBe("#d55e00");
    expect(polygonColour(option, "Direct")).not.toBe("#d55e00");
  },
};

/** A page filter narrows the fence before the grid is built. */
export const Filtered: Story = {
  args: { series: "channel", filters: "channel" },
  decorators: [
    withFilteredData(
      [RADIAL_STAGES],
      RADIAL_STAGE_ROWS,
      "channel",
      "Marketplace",
    ),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    expect(polygonNames(option)).toEqual(["Marketplace"]);
  },
};

/** `max` pins the one shared indicator maximum. */
export const Max: Story = {
  args: { series: "channel", max: 1000 },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<RadarOptionProbe>(canvasElement);
    expect(option.radar?.[0]?.indicator?.map((i) => i.max)).toEqual([
      1000, 1000, 1000, 1000,
    ]);
  },
};

/**
 * `select="crossfilter"`: toggling a legend entry publishes the remaining
 * channels — the consumer table narrows while the radar keeps every polygon.
 */
export const SelectCrossfilter: Story = {
  args: { series: "channel", filters: "channel", select: "crossfilter" },
  decorators: CROSSFILTER_DATA,
  render: (args) => (
    <>
      <RadarChart {...args} />
      <Table data="opts" filters="channel" />
    </>
  ),
  play: legendCrossfilterPlay(3, 3, "Marketplace"),
};

/** `title`, `height`, the SVG renderer, the dark theme and each error face. */
export const TitleAndSubtitle = RADIAL_DOC_STORIES.TitleAndSubtitle;
export const Height = RADIAL_DOC_STORIES.Height;
export const SvgRenderer = RADIAL_DOC_STORIES.SvgRenderer;
export const Dark = RADIAL_DOC_STORIES.Dark;
export const UnknownName = RADIAL_DOC_STORIES.UnknownName;
export const UnknownColumn = RADIAL_DOC_STORIES.UnknownColumn;
export const UnknownFmt = RADIAL_DOC_STORIES.UnknownFmt;
export const NoRows = RADIAL_DOC_STORIES.NoRows;
