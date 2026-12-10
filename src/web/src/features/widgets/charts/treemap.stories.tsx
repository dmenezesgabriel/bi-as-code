import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { withFilteredData } from "../../../../.storybook/decorators";
import {
  appliedOption,
  readyHost,
  tooltipFormatter,
} from "./series-chart.fixture";
import { expectAlertNaming } from "./series-chart-plays.fixture";
import {
  SESSION_FLOW,
  SESSION_FLOW_ROWS,
  SESSION_STAGES,
  type TreemapOptionProbe,
} from "./treemap-sankey-chart.fixture";
import {
  SESSION_FLOW_DATA,
  TREEMAP_SANKEY_DOC_STORIES,
} from "./treemap-sankey-doc-stories.fixture";
import { Treemap } from "./treemap";
import type { TreemapChartProps } from "./types";

const meta = {
  title: "Widgets/Charts/Treemap",
  component: Treemap,
  args: { data: "session_flow", category: "stage", value: "sessions" },
} satisfies Meta<TreemapChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One rectangle per query row, in the query's order, one flat level. */
export const Flat: Story = {
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "treemap chart of sessions by stage",
    );
    const option = await appliedOption<TreemapOptionProbe>(canvasElement);
    const series = option.series?.[0];
    expect(series?.type).toBe("treemap");
    expect(series?.data).toHaveLength(SESSION_FLOW_ROWS.length);
    expect(series?.data?.[0]?.name).toBe("Visited site");
    // A flat tree has no parent band to name.
    expect(series?.upperLabel?.show).toBeFalsy();
  },
};

/** `group="channel"` bands the stage rectangles under their channel. */
export const Grouped: Story = {
  args: { group: "channel" },
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "treemap chart of sessions by stage, grouped by channel",
    );
    const option = await appliedOption<TreemapOptionProbe>(canvasElement);
    const series = option.series?.[0];
    expect(series?.upperLabel?.show).toBe(true);
    expect(series?.data).toHaveLength(3);
    expect(series?.data?.[0]?.name).toBe("Direct");
  },
};

/** `labels` prints each rectangle's formatted measure under its name. */
export const Labels: Story = {
  args: { labels: true, valueFmt: "num0" },
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<TreemapOptionProbe>(canvasElement);
    expect(
      option.series?.[0]?.label?.formatter?.({
        name: "Purchased",
        value: 4200,
      }),
    ).toBe("Purchased\n4,200");
  },
};

/** Hovering a rectangle reads its measure and its share of the whole. */
export const ValueFormat: Story = {
  args: { valueFmt: "num0" },
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<TreemapOptionProbe>(canvasElement);
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })({
      name: "Purchased",
      value: 420,
    });
    expect(html).toContain("sessions: 420");
    expect(html).toContain("(2.6%)");
  },
};

/** `seriesColors` repaints the rectangles it names; the rest keep the palette. */
export const SeriesColors: Story = {
  args: { seriesColors: { Purchased: "#d55e00" } },
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<TreemapOptionProbe>(canvasElement);
    const painted = option.series?.[0]?.data?.find(
      (leaf) => leaf.name === "Purchased",
    );
    expect(painted?.itemStyle?.color).toBe("#d55e00");
  },
};

/** A page filter narrows the fence before the tree is built. */
export const Filtered: Story = {
  args: { group: "channel", filters: "channel" },
  decorators: [
    withFilteredData(
      [SESSION_FLOW],
      SESSION_FLOW_ROWS,
      "channel",
      "Marketplace",
    ),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<TreemapOptionProbe>(canvasElement);
    // One band remains: the filtered channel, carrying its own stages.
    expect(option.series?.[0]?.data?.map((band) => band.name)).toEqual([
      "Marketplace",
    ]);
    expect(option.series?.[0]?.data?.[0]?.children).toHaveLength(
      SESSION_STAGES.length,
    );
  },
};

/** A `group` the query does not return is named with the columns it does. */
export const UnknownGroup: Story = {
  args: { group: "nope" },
  decorators: SESSION_FLOW_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "channel"),
};

/** A query whose every rectangle is dropped shows the empty face. */
export const AllDropped = TREEMAP_SANKEY_DOC_STORIES.AllDroppedTreemap;

/** `title`, `height`, the SVG renderer, the dark theme and each error face. */
export const TitleAndSubtitle = TREEMAP_SANKEY_DOC_STORIES.TitleAndSubtitle;
export const Height = TREEMAP_SANKEY_DOC_STORIES.Height;
export const SvgRenderer = TREEMAP_SANKEY_DOC_STORIES.SvgRenderer;
export const Dark = TREEMAP_SANKEY_DOC_STORIES.Dark;
export const UnknownName = TREEMAP_SANKEY_DOC_STORIES.UnknownName;
export const UnknownColumn = TREEMAP_SANKEY_DOC_STORIES.UnknownCategory;
export const UnknownFmt = TREEMAP_SANKEY_DOC_STORIES.UnknownFmt;
export const NoRows = TREEMAP_SANKEY_DOC_STORIES.NoRows;
