import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import { CandlestickChart } from "./candlestick-chart";
import { DARK_CHART_TOKENS } from "./chart-tokens.fixture";
import {
  PRICE_ROWS,
  SHARE_PRICE,
  type CandlestickOptionProbe,
} from "./candlestick-chart.fixture";
import {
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
  expectDarkTheme,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import type { CandlestickChartProps } from "./types";

const PRICE_DATA = [withQueryData([SHARE_PRICE], dbWith(PRICE_ROWS))];

const meta = {
  title: "Widgets/Charts/CandlestickChart",
  component: CandlestickChart,
  args: {
    data: "share_price",
    x: "day",
    open: "open",
    high: "high",
    low: "low",
    close: "close",
  },
} satisfies Meta<CandlestickChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The four legs alone: one candle per day, no volume band. */
export const Candles: Story = {
  decorators: PRICE_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "candlestick chart of open, high, low, close by day",
    );
    const option = await appliedOption<CandlestickOptionProbe>(canvasElement);
    expect(option.series).toHaveLength(1);
    expect(option.series?.[0]?.type).toBe("candlestick");
    // [x, open, close, low, high] — the body sits between the wick.
    expect(option.series?.[0]?.data?.[0]).toEqual([
      PRICE_ROWS[0]?.day,
      96.2,
      98.8,
      95.1,
      99.4,
    ]);
    expect(option.yAxis).toHaveLength(1);
    expect(option.xAxis?.[0]?.type).toBe("time");
  },
};

/** `volume="shares"` draws the day's share count on a second value axis, in the bottom third. */
export const WithVolume: Story = {
  args: { volume: "shares" },
  decorators: PRICE_DATA,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "candlestick chart of open, high, low, close by day, with volume from shares",
    );
    const option = await appliedOption<CandlestickOptionProbe>(canvasElement);
    expect(option.series?.[1]?.type).toBe("bar");
    expect(option.series?.[1]?.yAxisIndex).toBe(1);
    expect(option.yAxis?.[1]).toMatchObject({
      position: "right",
      max: 17_160_000,
    });
  },
};

/** `upColor`/`downColor` repaint the bodies; the defaults are the theme's positive and negative tokens. */
export const UpDownColors: Story = {
  args: { upColor: "#0a8f5a", downColor: "#b42318" },
  decorators: PRICE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CandlestickOptionProbe>(canvasElement);
    expect(option.series?.[0]?.itemStyle).toMatchObject({
      color: "#0a8f5a",
      color0: "#b42318",
    });
  },
};

/** `xFmt`/`yFmt`/`volumeFmt` format the tooltip's date, price legs and volume row. */
export const Formats: Story = {
  args: {
    volume: "shares",
    xFmt: "shortdate",
    yFmt: "usd2",
    volumeFmt: "num0k",
  },
  decorators: PRICE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<{
      tooltip?: { formatter?: unknown }[];
    }>(canvasElement);
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })([
      { dataIndex: 0 },
    ]);
    expect(html).toContain("Jan 5/26");
    expect(html).toContain("Open: $96.20");
    expect(html).toContain("Volume: 4,820k");
  },
};

/** The dark theme's positive and negative tokens paint the bodies on the dark surface. */
export const Dark: Story = {
  args: { volume: "shares" },
  decorators: [withThemeMode("dark"), ...PRICE_DATA],
  play: async ({ canvasElement }) => {
    await expectDarkTheme(canvasElement);
    const option = await appliedOption<CandlestickOptionProbe>(canvasElement);
    expect(option.series?.[0]?.itemStyle).toMatchObject({
      color: DARK_CHART_TOKENS.positive,
      color0: DARK_CHART_TOKENS.negative,
    });
  },
};

/** `renderer="svg"` draws SVG instead of a canvas. */
export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: PRICE_DATA,
  play: ({ canvasElement }) => expectSvgHost(canvasElement),
};

/** `title` heads the chart and `subtitle` sits under it, above the plot. */
export const TitleAndSubtitle: Story = {
  args: { title: "Share price", subtitle: "The quarter's daily close" },
  decorators: PRICE_DATA,
  play: ({ canvas }) =>
    expectHeading(canvas, "Share price", "The quarter's daily close"),
};

/** `height` sets the chart's height in pixels. */
export const Height: Story = {
  args: { height: 180 },
  decorators: PRICE_DATA,
  play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
};

/** A `data` naming no fence alerts in the chart's place. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: PRICE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
};

/** A column the query does not return is named, with the columns it does. */
export const UnknownColumn: Story = {
  args: { close: "nope" },
  decorators: PRICE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "day"),
};

/** A format code the column cannot take names itself in the alert. */
export const UnknownFmt: Story = {
  args: { yFmt: "bogus" },
  decorators: PRICE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
};

/** A query that returns no rows shows "0 rows" at the chart's height. */
export const NoRows: Story = {
  decorators: [withQueryData([SHARE_PRICE], dbWith([]))],
  play: ({ canvas }) => expectNoRowsFace(canvas),
};
