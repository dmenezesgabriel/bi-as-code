import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { withQueryData } from "../../../../.storybook/decorators";
import { PolarChart } from "./polar-chart";
import {
  barColour,
  barNames,
  RADIAL_BINDINGS,
  RADIAL_MANY,
  RADIAL_MANY_ROWS,
  RADIAL_STAGE_CATEGORIES,
  type PolarOptionProbe,
} from "./radial-chart.fixture";
import {
  RADIAL_DOC_STORIES,
  RADIAL_DATA,
} from "./radial-chart-doc-stories.fixture";
import {
  expectFilteredRadialNames,
  expectSeriesColour,
  RADIAL_FILTERED_DATA,
  radialCrossfilterStory,
} from "./radial-story-fixtures";
import {
  dbWith,
  appliedOption,
  readyHost,
  tooltipFormatter,
} from "./series-chart.fixture";
import type { PolarChartProps } from "./types";

/** The crowded-angle scene: eleven stages and no channel. */
const MANY_CATEGORIES_DATA = [
  withQueryData([RADIAL_MANY], dbWith(RADIAL_MANY_ROWS)),
];

const meta = {
  title: "Widgets/Charts/PolarChart",
  component: PolarChart,
  args: { ...RADIAL_BINDINGS },
} satisfies Meta<PolarChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without `series` the measure draws one bar series, so there is no legend. */
export const SingleSeries: Story = {
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "polar chart of sessions by stage",
    );
    const option = await appliedOption<PolarOptionProbe>(canvasElement);
    expect(option.angleAxis?.[0]?.data).toEqual([...RADIAL_STAGE_CATEGORIES]);
    expect(barNames(option)).toEqual(["sessions"]);
    expect(option.legend ?? []).toHaveLength(0);
  },
};

/**
 * `series="channel"` draws one bar series per channel, stacked at each
 * angle by default, and shows the legend.
 */
export const Stacked: Story = {
  args: { series: "channel" },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "polar chart of sessions by stage, split by channel",
    );
    const option = await appliedOption<PolarOptionProbe>(canvasElement);
    expect(option.angleAxis?.[0]?.data).toEqual([...RADIAL_STAGE_CATEGORIES]);
    expect(barNames(option)).toEqual(["Direct", "Marketplace", "Partner"]);
    expect(option.series?.map((series) => series.stack)).toEqual([
      "total",
      "total",
      "total",
    ]);
    expect(option.legend).toHaveLength(1);
  },
};

/** `stack={false}` draws each channel's bars side by side at every angle. */
export const SideBySide: Story = {
  args: { series: "channel", stack: false },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PolarOptionProbe>(canvasElement);
    expect(option.series?.map((series) => series.stack)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  },
};

/** Past ten angles the labels turn diagonal and step a point smaller. */
export const ManyCategories: Story = {
  args: { data: "radial_many" },
  decorators: MANY_CATEGORIES_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PolarOptionProbe>(canvasElement);
    expect(option.angleAxis?.[0]?.axisLabel?.rotate).toBe(45);
    expect(option.angleAxis?.[0]?.axisLabel?.fontSize).toBe(10);
  },
};

/** `valueFmt` formats the measure the tooltip reads. */
export const ValueFormat: Story = {
  args: { series: "channel", valueFmt: "num0" },
  decorators: RADIAL_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<PolarOptionProbe>(canvasElement);
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })({
      seriesName: "Direct",
      name: "Visited",
      value: 1234.4,
      dataIndex: 0,
    });
    expect(html).toBe("Direct<br/>Visited: 1,234");
  },
};

/** `seriesColors` repaints the bar series it names; the rest keep the palette. */
export const SeriesColors: Story = {
  args: { series: "channel", seriesColors: { Marketplace: "#d55e00" } },
  decorators: RADIAL_DATA,
  play: expectSeriesColour<PolarOptionProbe>(barColour),
};

/** A page filter narrows the fence before the ring is built. */
export const Filtered: Story = {
  args: { series: "channel", filters: "channel" },
  decorators: RADIAL_FILTERED_DATA,
  play: expectFilteredRadialNames<PolarOptionProbe>(barNames),
};

/**
 * `select="crossfilter"`: toggling a legend entry publishes the remaining
 * channels — the consumer table narrows while the ring keeps every series.
 */
export const SelectCrossfilter: Story = {
  ...radialCrossfilterStory(PolarChart, 4),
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
