import type { StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import { RADIAL_STAGES, RADIAL_STAGE_ROWS } from "./radial-chart.fixture";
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
import type { PolarChartProps, RadarChartProps } from "./types";

/** The `radial_stages` fence answering with every row, as both charts bind it. */
export const RADIAL_DATA = [
  withQueryData([RADIAL_STAGES], dbWith(RADIAL_STAGE_ROWS)),
];

/** The frame props a radar and a polar declare identically. */
type RadialDocStory = StoryObj<RadarChartProps & PolarChartProps>;

/**
 * The reference-page examples the radar and the polar document the same way
 * — the frame, the theme and every error face. The stories name no
 * component: each chart's `*.stories.tsx` re-exports the ones it documents
 * under `meta.component`, which supplies the column bindings.
 *
 * @example
 * export const Height: Story = RADIAL_DOC_STORIES.Height;
 */
export const RADIAL_DOC_STORIES = {
  /** `title` heads the chart and `subtitle` sits under it, above the plot. */
  TitleAndSubtitle: {
    args: {
      title: "Sessions by checkout stage",
      subtitle: "Every channel, the quarter",
    },
    decorators: RADIAL_DATA,
    play: ({ canvas }) =>
      expectHeading(
        canvas,
        "Sessions by checkout stage",
        "Every channel, the quarter",
      ),
  },
  /** `height` sets the chart's height in pixels. */
  Height: {
    args: { height: 180 },
    decorators: RADIAL_DATA,
    play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
  },
  /** `renderer="svg"` draws SVG instead of a canvas. */
  SvgRenderer: {
    args: { renderer: "svg" },
    decorators: RADIAL_DATA,
    play: ({ canvasElement }) => expectSvgHost(canvasElement),
  },
  /** The dark theme paints the chart's marks on the dark surface. */
  Dark: {
    decorators: [withThemeMode("dark"), ...RADIAL_DATA],
    play: async ({ canvasElement }) => {
      const host = await readyHost(canvasElement);
      expect(host).toHaveAttribute("data-echarts-theme", "dark");
    },
  },
  /** A `data` naming no fence alerts in the chart's place. */
  UnknownName: {
    args: { data: "ghost" },
    decorators: RADIAL_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
  },
  /** A `category` the query does not return is named, with the columns it does. */
  UnknownColumn: {
    args: { category: "nope" },
    decorators: RADIAL_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "stage"),
  },
  /** A format code the column cannot take names itself in the alert. */
  UnknownFmt: {
    args: { valueFmt: "bogus" },
    decorators: RADIAL_DATA,
    play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
  },
  /** A query that returns no rows shows "0 rows" at the chart's height. */
  NoRows: {
    decorators: [withQueryData([RADIAL_STAGES], dbWith([]))],
    play: ({ canvas }) => expectNoRowsFace(canvas),
  },
} satisfies Record<string, RadialDocStory>;
