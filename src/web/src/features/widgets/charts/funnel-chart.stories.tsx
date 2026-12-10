import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withPageFilters,
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import type { Row } from "../../data/types";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { Table } from "../table/table";
import {
  CHANNEL_MIX,
  CHECKOUT_STAGES,
  STAGE_ROWS,
  dbChannels,
  legendCrossfilterPlay,
} from "./category-share-chart.fixture";
import { FunnelChart } from "./funnel-chart";
import {
  OPTS,
  appliedOption,
  dbWith,
  expectHeading,
  expectHostHeight,
  expectSvgHost,
  readyHost,
} from "./series-chart.fixture";
import {
  expectAlertNaming,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import type { FunnelChartProps } from "./types";

/** The funnel shape the plays read back off the live option. */
interface FunnelOptionProbe {
  series?: {
    type?: string;
    sort?: string;
    label?: {
      show?: boolean;
      position?: string;
      formatter?: (param: { name?: string; value?: number }) => string;
    };
    data?: { name?: string; value?: number; itemStyle?: { color?: string } }[];
  }[];
  legend?: unknown[];
}

const STAGE_DATA = [withQueryData([CHECKOUT_STAGES], dbWith(STAGE_ROWS))];

/** Long stage names: the inside labels hide rather than crowd. */
const LONG_STAGE_ROWS: Row[] = [
  { stage: "Visited the checkout page", sessions: 1000 },
  { stage: "Entered payment details", sessions: 420 },
  { stage: "Paid", sessions: 180 },
];

/** Every stage off the chart — a null category here, a null measure next. */
const ALL_DROPPED_ROWS: Row[] = [
  { stage: null, sessions: 1000 },
  { stage: "Paid", sessions: "x" },
];

const CROSSFILTER_DATA = [
  withQueryData([CHANNEL_MIX, OPTS], dbChannels()),
  withPageFilters(new FakeFilterUrlPort("")),
];

const meta = {
  title: "Widgets/Charts/FunnelChart",
  component: FunnelChart,
  args: { data: "checkout_stages", category: "stage", value: "sessions" },
} satisfies Meta<FunnelChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One stage per query row, in the query's order, names inside. */
export const Stages: Story = {
  decorators: STAGE_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "funnel chart of sessions by stage",
    );
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    expect(option.series?.[0]?.type).toBe("funnel");
    // `sort: "none"` keeps the fence's `order by` as the stage sequence.
    expect(option.series?.[0]?.sort).toBe("none");
    expect(option.series?.[0]?.data?.map((stage) => stage.name)).toEqual([
      "Visited",
      "Added to cart",
      "Paid",
    ]);
    // The names sit inside the stages, so no legend is drawn by default.
    expect(option.legend ?? []).toEqual([]);
  },
};

/** One row draws one full-width stage. */
export const SingleStage: Story = {
  decorators: [
    withQueryData([CHECKOUT_STAGES], dbWith(STAGE_ROWS.slice(0, 1))),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toMatchObject([
      { name: "Visited", value: 1000 },
    ]);
  },
};

/** Long stage names shorten to their stage's width instead of spilling off it. */
export const LongStageNames: Story = {
  decorators: [withQueryData([CHECKOUT_STAGES], dbWith(LONG_STAGE_ROWS))],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    expect(option.series?.[0]?.label).toMatchObject({
      show: true,
      position: "inside",
    });
    expect(option.series?.[0]?.data).toHaveLength(3);
  },
};

/**
 * `legend={true}` moves the stage names into a legend row above the plot and
 * leaves each stage carrying its measure alone inside.
 */
export const Legend: Story = {
  args: { legend: true },
  decorators: STAGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    expect(option.legend).toHaveLength(1);
    expect(
      option.series?.[0]?.label?.formatter?.({ name: "Visited", value: 1000 }),
    ).toBe("1,000");
  },
};

/** `valueFmt` formats the measure on each stage's inside label. */
export const ValueFormat: Story = {
  args: { valueFmt: "num0" },
  decorators: STAGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    expect(
      option.series?.[0]?.label?.formatter?.({ name: "Paid", value: 180 }),
    ).toBe("Paid\n180");
  },
};

/** `seriesColors` repaints the stages it names; the rest keep the palette. */
export const SeriesColors: Story = {
  args: { seriesColors: { Paid: "#d55e00" } },
  decorators: STAGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    const stage = option.series?.[0]?.data?.find(
      (item) => item.name === "Paid",
    );
    expect(stage?.itemStyle?.color).toBe("#d55e00");
  },
};

/**
 * `select="crossfilter"` with the opt-in legend: toggling a stage publishes
 * the remaining categories — the consumer table narrows while the funnel
 * keeps every stage. The stage rows are the channel fixture so the consumer
 * has a field of its own to narrow.
 */
export const SelectCrossfilter: Story = {
  args: {
    data: "channel_mix",
    category: "channel",
    value: "orders",
    legend: true,
    filters: "channel",
    select: "crossfilter",
  },
  decorators: CROSSFILTER_DATA,
  render: (args) => (
    <>
      <FunnelChart {...args} />
      <Table data="opts" filters="channel" />
    </>
  ),
  play: legendCrossfilterPlay(3, 3, "Partner"),
};

/** Rows whose measures are all dropped leave nothing to draw. */
export const AllDropped: Story = {
  decorators: [withQueryData([CHECKOUT_STAGES], dbWith(ALL_DROPPED_ROWS))],
  play: async ({ canvas }) => {
    await expectNoRowsFace(canvas);
  },
};

/** A query that returns no rows shows "0 rows" at the chart's height. */
export const NoRows: Story = {
  decorators: [withQueryData([CHECKOUT_STAGES], dbWith([]))],
  play: async ({ canvas }) => {
    await expectNoRowsFace(canvas);
  },
};

/** `title` heads the chart and `subtitle` sits under it, above the stages. */
export const TitleAndSubtitle: Story = {
  args: { title: "Checkout funnel", subtitle: "Sessions per stage" },
  decorators: STAGE_DATA,
  play: ({ canvas }) =>
    expectHeading(canvas, "Checkout funnel", "Sessions per stage"),
};

/** `height` sets the chart's height in pixels. */
export const Height: Story = {
  args: { height: 180 },
  decorators: STAGE_DATA,
  play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
};

/** `renderer="svg"` draws SVG instead of a canvas. */
export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: STAGE_DATA,
  play: ({ canvasElement }) => expectSvgHost(canvasElement),
};

/** The dark theme paints the stages and their labels on the dark surface. */
export const Dark: Story = {
  decorators: [withThemeMode("dark"), ...STAGE_DATA],
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute("data-echarts-theme", "dark");
    const option = await appliedOption<FunnelOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(3);
  },
};

/** A `data` naming no fence alerts in the chart's place. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: STAGE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
};

/** A column the query does not return is named, with the columns it does. */
export const UnknownColumn: Story = {
  args: { category: "nope" },
  decorators: STAGE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "stage"),
};

/** A format code the column cannot take names itself in the alert. */
export const UnknownFmt: Story = {
  args: { valueFmt: "bogus" },
  decorators: STAGE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
};
