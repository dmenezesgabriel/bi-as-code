import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { withFilteredData } from "../../../../.storybook/decorators";
import { SankeyChart } from "./sankey-chart";
import {
  appliedOption,
  readyHost,
  tooltipFormatter,
} from "./series-chart.fixture";
import {
  SESSION_FLOW,
  SESSION_FLOW_ROWS,
  type SankeyOptionProbe,
} from "./treemap-sankey-chart.fixture";
import {
  SESSION_FLOW_DATA,
  TREEMAP_SANKEY_DOC_STORIES,
} from "./treemap-sankey-doc-stories.fixture";
import type { SankeyChartProps } from "./types";

const meta = {
  title: "Widgets/Charts/SankeyChart",
  component: SankeyChart,
  args: {
    data: "session_flow",
    source: "channel",
    target: "stage",
    value: "sessions",
  },
} satisfies Meta<SankeyChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * One node per distinct endpoint and one link per query row, laid out left
 * to right in the query's node order with every edge labelled.
 */
export const Flows: Story = {
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "sankey chart of sessions from channel to stage",
    );
    const option = await appliedOption<SankeyOptionProbe>(canvasElement);
    const series = option.series?.[0];
    expect(series?.type).toBe("sankey");
    expect(series?.links).toHaveLength(SESSION_FLOW_ROWS.length);
    expect(series?.data).toHaveLength(7);
    expect(series?.label?.show).toBe(true);
    expect(series?.edgeLabel?.show).toBe(true);
    // A link takes its source node's colour.
    expect(series?.lineStyle?.color).toBe("source");
  },
};

/** `valueFmt` formats the flow on every edge and in the tooltip. */
export const ValueFormat: Story = {
  args: { valueFmt: "num0" },
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<SankeyOptionProbe>(canvasElement);
    expect(
      option.series?.[0]?.edgeLabel?.formatter?.({
        data: { value: 4200, source: "Direct" },
      }),
    ).toBe("4,200");
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })({
      data: { source: "Direct", target: "Visited site", value: 4200 },
    });
    expect(html).toContain("Direct → Visited site");
    expect(html).toContain("sessions: 4,200");
  },
};

/** `seriesColors` repaints the nodes it names; the rest keep the palette. */
export const SeriesColors: Story = {
  args: { seriesColors: { Marketplace: "#d55e00" } },
  decorators: SESSION_FLOW_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<SankeyOptionProbe>(canvasElement);
    const painted = option.series?.[0]?.data?.find(
      (node) => node.name === "Marketplace",
    );
    expect(painted?.itemStyle?.color).toBe("#d55e00");
  },
};

/** A page filter narrows the fence before the graph is built. */
export const Filtered: Story = {
  args: { filters: "channel" },
  decorators: [
    withFilteredData(
      [SESSION_FLOW],
      SESSION_FLOW_ROWS,
      "channel",
      "Marketplace",
    ),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<SankeyOptionProbe>(canvasElement);
    // The filtered channel's own flow only: its four rows and its node.
    expect(option.series?.[0]?.links).toHaveLength(4);
    expect(option.series?.[0]?.data?.map((node) => node.name)).toContain(
      "Marketplace",
    );
  },
};

/** A query whose every flow is dropped shows the empty face. */
export const AllDropped = TREEMAP_SANKEY_DOC_STORIES.AllDroppedFlow;

/** `title`, `height`, the SVG renderer, the dark theme and each error face. */
export const TitleAndSubtitle = TREEMAP_SANKEY_DOC_STORIES.TitleAndSubtitle;
export const Height = TREEMAP_SANKEY_DOC_STORIES.Height;
export const SvgRenderer = TREEMAP_SANKEY_DOC_STORIES.SvgRenderer;
export const Dark = TREEMAP_SANKEY_DOC_STORIES.Dark;
export const UnknownName = TREEMAP_SANKEY_DOC_STORIES.UnknownName;
export const UnknownColumn = TREEMAP_SANKEY_DOC_STORIES.UnknownTarget;
export const UnknownFmt = TREEMAP_SANKEY_DOC_STORIES.UnknownFmt;
export const NoRows = TREEMAP_SANKEY_DOC_STORIES.NoRows;
