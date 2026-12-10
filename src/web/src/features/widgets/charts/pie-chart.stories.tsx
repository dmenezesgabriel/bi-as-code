import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withFilteredData,
  withPageFilters,
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { Table } from "../table/table";
import {
  CHANNEL_MIX,
  CHANNEL_ROWS,
  dbChannels,
  legendCrossfilterPlay,
} from "./category-share-chart.fixture";
import { PieChart } from "./pie-chart";
import {
  OPTS,
  appliedOption,
  dbWith,
  expectHeading,
  expectHostHeight,
  expectSvgHost,
  readyHost,
  tooltipFormatter,
} from "./series-chart.fixture";
import {
  expectAlertNaming,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import type { PieChartProps } from "./types";

/** The share shape the plays read back off the live option. */
interface PieOptionProbe {
  series?: {
    type?: string;
    radius?: unknown[];
    label?: { show?: boolean; position?: string };
    data?: { name?: string; value?: number; itemStyle?: { color?: string } }[];
  }[];
  legend?: unknown[];
  tooltip?: { formatter?: (param: unknown) => string }[];
}

const CHANNEL_DATA = [withQueryData([CHANNEL_MIX], dbWith(CHANNEL_ROWS))];

/** A ring whose legend is off, so the longest name drives the radius. */
const LONG_NAMES_ROWS: Row[] = [
  { channel: "Paid search campaigns", orders: 120 },
  { channel: "Email", orders: 40 },
];

/** Every measure off the chart — non-numeric here, negative in the docs. */
const ALL_DROPPED_ROWS: Row[] = [
  { channel: "Direct", orders: "x" },
  { channel: "Marketplace", orders: -113 },
];

const CROSSFILTER_DATA = [
  withQueryData([CHANNEL_MIX, OPTS], dbChannels()),
  withPageFilters(new FakeFilterUrlPort("")),
];

const meta = {
  title: "Widgets/Charts/PieChart",
  component: PieChart,
  args: { data: "channel_mix", category: "channel", value: "orders" },
} satisfies Meta<PieChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One slice per query row, in the query's order, names in the legend. */
export const Pie: Story = {
  decorators: CHANNEL_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "pie chart of orders by channel",
    );
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    expect(option.series?.[0]?.type).toBe("pie");
    expect(option.series?.[0]?.radius).toEqual([0, "70%"]);
    expect(option.series?.[0]?.data?.map((slice) => slice.name)).toEqual([
      "Direct",
      "Marketplace",
      "Partner",
    ]);
    expect(option.legend).toHaveLength(1);
  },
};

/** `innerRadius` draws the donut hole; the names stay in the legend. */
export const Donut: Story = {
  args: { innerRadius: 55 },
  decorators: CHANNEL_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "donut chart of orders by channel",
    );
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    expect(option.series?.[0]?.radius).toEqual([55, "70%"]);
  },
};

/** One row draws one slice; its name still sits in the legend. */
export const SingleSlice: Story = {
  decorators: [withQueryData([CHANNEL_MIX], dbWith(CHANNEL_ROWS.slice(0, 1)))],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toMatchObject([
      { name: "Direct", value: 163 },
    ]);
  },
};

/** `legend={false}` moves the names onto the ring, outside the slices. */
export const NoLegend: Story = {
  args: { legend: false },
  decorators: CHANNEL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    expect(option.series?.[0]?.label).toMatchObject({
      show: true,
      position: "outside",
    });
    expect(option.legend ?? []).toEqual([]);
  },
};

/** A long outside label shrinks the ring rather than colliding with it. */
export const LongNames: Story = {
  args: { legend: false },
  decorators: [withQueryData([CHANNEL_MIX], dbWith(LONG_NAMES_ROWS))],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    const outer = Number.parseFloat(String(option.series?.[0]?.radius?.[1]));
    expect(outer).toBeLessThan(70);
    expect(outer).toBeGreaterThanOrEqual(45);
  },
};

/** `valueFmt` formats the measure in the tooltip; the share stays a percent. */
export const ValueFormat: Story = {
  args: { valueFmt: "usd0" },
  decorators: CHANNEL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })({
      name: "Direct",
      value: 163,
    });
    expect(html).toContain("orders: $163");
    expect(html).toContain("45.9%");
  },
};

/** `seriesColors` repaints the slices it names; the rest keep the palette. */
export const SeriesColors: Story = {
  args: { seriesColors: { Marketplace: "#d55e00" } },
  decorators: CHANNEL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    const slice = option.series?.[0]?.data?.find(
      (item) => item.name === "Marketplace",
    );
    expect(slice?.itemStyle?.color).toBe("#d55e00");
  },
};

/** A page filter narrows the fence before the model sees a row. */
export const Filtered: Story = {
  args: { filters: "channel" },
  decorators: [
    withFilteredData([CHANNEL_MIX], CHANNEL_ROWS, "channel", "Marketplace"),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data?.map((slice) => slice.name)).toEqual([
      "Marketplace",
    ]);
  },
};

/**
 * `select="crossfilter"`: toggling a legend entry publishes the remaining
 * channels — the consumer table narrows while the pie keeps every slice.
 */
export const SelectCrossfilter: Story = {
  args: { filters: "channel", select: "crossfilter" },
  decorators: CROSSFILTER_DATA,
  render: (args) => (
    <>
      <PieChart {...args} />
      <Table data="opts" filters="channel" />
    </>
  ),
  play: legendCrossfilterPlay(3, 3, "Marketplace"),
};

/** Rows whose measures are all dropped leave nothing to divide. */
export const AllDropped: Story = {
  decorators: [withQueryData([CHANNEL_MIX], dbWith(ALL_DROPPED_ROWS))],
  play: async ({ canvas }) => {
    await expectNoRowsFace(canvas);
  },
};

/** A query that returns no rows shows "0 rows" at the chart's height. */
export const NoRows: Story = {
  decorators: [withQueryData([CHANNEL_MIX], dbWith([]))],
  play: async ({ canvas }) => {
    await expectNoRowsFace(canvas);
  },
};

/** `title` heads the chart and `subtitle` sits under it, above the plot. */
export const TitleAndSubtitle: Story = {
  args: { title: "Order mix by channel", subtitle: "Share of orders" },
  decorators: CHANNEL_DATA,
  play: ({ canvas }) =>
    expectHeading(canvas, "Order mix by channel", "Share of orders"),
};

/** `height` sets the chart's height in pixels. */
export const Height: Story = {
  args: { height: 180 },
  decorators: CHANNEL_DATA,
  play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
};

/** `renderer="svg"` draws SVG instead of a canvas. */
export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: CHANNEL_DATA,
  play: ({ canvasElement }) => expectSvgHost(canvasElement),
};

/** The dark theme paints the ring and the tooltip on the dark surface. */
export const Dark: Story = {
  decorators: [withThemeMode("dark"), ...CHANNEL_DATA],
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute("data-echarts-theme", "dark");
    const option = await appliedOption<PieOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(3);
  },
};

/** A `data` naming no fence alerts in the chart's place. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: CHANNEL_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
};

/** A column the query does not return is named, with the columns it does. */
export const UnknownColumn: Story = {
  args: { value: "nope" },
  decorators: CHANNEL_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "channel"),
};

/** A format code the column cannot take names itself in the alert. */
export const UnknownFmt: Story = {
  args: { valueFmt: "bogus" },
  decorators: CHANNEL_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
};
