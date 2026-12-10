import type { StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import {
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
import {
  DROPPED_FLOW_ROWS,
  DROPPED_TREEMAP_ROWS,
  SESSION_FLOW,
  SESSION_FLOW_ROWS,
} from "./treemap-sankey-chart.fixture";
import type { SankeyChartProps, TreemapChartProps } from "./types";

/** The `session_flow` fence answering with every row, as both charts bind it. */
export const SESSION_FLOW_DATA = [
  withQueryData([SESSION_FLOW], dbWith(SESSION_FLOW_ROWS)),
];

/** The frame props a treemap and a sankey declare identically. */
type FlowDocStory = StoryObj<TreemapChartProps & SankeyChartProps>;

/**
 * The reference-page examples the treemap and the sankey document the same
 * way — the frame, the theme and every error face. The stories name no
 * component: each chart's `*.stories.tsx` re-exports the ones it documents
 * under `meta.component`, which supplies the column bindings.
 *
 * @example
 * export const Height: Story = TREEMAP_SANKEY_DOC_STORIES.Height;
 */
export const TREEMAP_SANKEY_DOC_STORIES = {
  /** `title` heads the chart and `subtitle` sits under it, above the plot. */
  TitleAndSubtitle: {
    args: {
      title: "Sessions by channel",
      subtitle: "All channels, the quarter",
    },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvas }) =>
      expectHeading(canvas, "Sessions by channel", "All channels, the quarter"),
  },
  /** `height` sets the chart's height in pixels. */
  Height: {
    args: { height: 180 },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
  },
  /** `renderer="svg"` draws SVG instead of a canvas. */
  SvgRenderer: {
    args: { renderer: "svg" },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvasElement }) => expectSvgHost(canvasElement),
  },
  /** The dark theme paints the chart's marks on the dark surface. */
  Dark: {
    decorators: [withThemeMode("dark"), ...SESSION_FLOW_DATA],
    play: async ({ canvasElement }) => {
      const host = await readyHost(canvasElement);
      expect(host).toHaveAttribute("data-echarts-theme", "dark");
    },
  },
  /** A `data` naming no fence alerts in the chart's place. */
  UnknownName: {
    args: { data: "ghost" },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
  },
  /** A `category` the query does not return is named, with the columns it does. */
  UnknownCategory: {
    args: { category: "nope" },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "stage"),
  },
  /** A `target` the query does not return is named, with the columns it does. */
  UnknownTarget: {
    args: { target: "nope" },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "stage"),
  },
  /** A format code the column cannot take names itself in the alert. */
  UnknownFmt: {
    args: { valueFmt: "bogus" },
    decorators: SESSION_FLOW_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
  },
  /** A query that returns no rows shows "0 rows" at the chart's height. */
  NoRows: {
    decorators: [withQueryData([SESSION_FLOW], dbWith([]))],
    play: ({ canvas }) => expectNoRowsFace(canvas),
  },
  /** Rows whose every measure is dropped leave nothing to draw. */
  AllDroppedTreemap: {
    decorators: [withQueryData([SESSION_FLOW], dbWith(DROPPED_TREEMAP_ROWS))],
    play: ({ canvas }) => expectNoRowsFace(canvas),
  },
  /** Rows whose every flow is dropped leave nothing to draw. */
  AllDroppedFlow: {
    decorators: [withQueryData([SESSION_FLOW], dbWith(DROPPED_FLOW_ROWS))],
    play: ({ canvas }) => expectNoRowsFace(canvas),
  },
} satisfies Record<string, FlowDocStory>;
