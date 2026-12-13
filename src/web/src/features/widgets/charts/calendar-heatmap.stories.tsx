import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withFilteredData,
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import { CalendarHeatmap } from "./calendar-heatmap";
import { cieLightness } from "./colour-math";
import {
  DAILY_ORDERS,
  DAILY_ROWS,
  SPARSE_ROWS,
  TWO_YEAR_ROWS,
  type CalendarOptionProbe,
} from "./calendar-heatmap.fixture";
import {
  appliedOption,
  dbWith,
  expectHeading,
  expectHostHeight,
  expectSvgHost,
  readyHost,
} from "./series-chart.fixture";
import {
  expectAlertNaming,
  expectDarkTheme,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import type { CalendarHeatmapProps } from "./types";

const DAILY = [withQueryData([DAILY_ORDERS], dbWith(DAILY_ROWS))];

const meta = {
  title: "Widgets/Charts/CalendarHeatmap",
  component: CalendarHeatmap,
  args: { data: "daily_orders", date: "order_date", value: "orders" },
} satisfies Meta<CalendarHeatmapProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One year of days: one calendar, one heatmap series, a strip under it. */
export const DailyCells: Story = {
  decorators: DAILY,
  play: async ({ canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host.querySelector("canvas")).not.toBeNull();
    expect(host).toHaveAttribute(
      "aria-label",
      "calendar heatmap of orders by order_date",
    );
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.calendar).toHaveLength(1);
    expect(option.calendar?.[0]?.range).toBe("2026");
    expect(option.calendar?.[0]?.itemStyle?.color).toBe("transparent");
    expect(option.series).toHaveLength(1);
    expect(option.series?.[0]?.type).toBe("heatmap");
    expect(option.series?.[0]?.data).toHaveLength(DAILY_ROWS.length);
    expect(option.visualMap?.[0]?.min).toBe(1);
    expect(option.visualMap?.[0]?.max).toBe(9);
  },
};

/** Rows spanning two years stack one calendar per year, the second below the first. */
export const TwoYears: Story = {
  decorators: [withQueryData([DAILY_ORDERS], dbWith(TWO_YEAR_ROWS))],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.calendar?.map((entry) => entry.range)).toEqual([
      "2025",
      "2026",
    ]);
    expect(option.calendar?.[1]?.top).toBeGreaterThan(
      option.calendar?.[0]?.top ?? 0,
    );
    expect(option.series?.[1]?.data).toEqual(
      expect.arrayContaining([["2026-01-01", 7]]),
    );
  },
};

/** A day the fence does not return has no cell — no zero-fill. */
export const SparseDays: Story = {
  decorators: [withQueryData([DAILY_ORDERS], dbWith(SPARSE_ROWS))],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(SPARSE_ROWS.length);
    expect(option.series?.[0]?.data).not.toContainEqual(["2026-07-20", 6]);
  },
};

/** `valueFmt` formats the strip's ends and the tooltip. */
export const ValueFormat: Story = {
  args: { valueFmt: "num0" },
  decorators: DAILY,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.visualMap?.[0]?.text).toEqual(["9", "1"]);
  },
};

/** `colorScale` with one colour expands to a ramp that clears the floor. */
export const ColorScale: Story = {
  args: { colorScale: "#d97706" },
  decorators: DAILY,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.visualMap?.[0]?.inRange?.color).toEqual([
      "#d97706",
      "#613705",
    ]);
  },
};

/** `legend={false}` hides the strip; the tooltip still reads each day. */
export const NoLegend: Story = {
  args: { legend: false },
  decorators: DAILY,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.visualMap?.[0]?.show).toBe(false);
  },
};

/** `height` sizes the host; the year band fills it around the strip. */
export const Height: Story = {
  args: { height: 170 },
  decorators: DAILY,
  play: ({ canvasElement }) => expectHostHeight(canvasElement, 170),
};

/** `title` heads the chart and `subtitle` sits under it, above the grid. */
export const TitleAndSubtitle: Story = {
  args: { title: "Orders per day", subtitle: "The trading quarter" },
  decorators: DAILY,
  play: ({ canvas }) =>
    expectHeading(canvas, "Orders per day", "The trading quarter"),
};

/** The dark theme runs the ramp from the accent to a lighter one. */
export const Dark: Story = {
  decorators: [withThemeMode("dark"), ...DAILY],
  play: async ({ canvasElement }) => {
    await expectDarkTheme(canvasElement);
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    const [low, high] = option.visualMap?.[0]?.inRange?.color ?? [];
    expect(low).toBe("#0072b2");
    expect(cieLightness(high!)).toBeGreaterThanOrEqual(91);
  },
};

/** `renderer="svg"` draws SVG instead of a canvas. */
export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: DAILY,
  play: ({ canvasElement }) => expectSvgHost(canvasElement),
};

/** `filters="channel"` wraps the fence with the page filter's predicate. */
export const Filtered: Story = {
  args: { filters: "channel" },
  decorators: [
    withFilteredData([DAILY_ORDERS], DAILY_ROWS, "channel", "Marketplace"),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<CalendarOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toEqual([
      ["2026-07-09", 8],
      ["2026-07-10", 6],
      ["2026-07-15", 9],
      ["2026-07-21", 3],
    ]);
  },
};

/** A `data` naming no fence alerts in the chart's place. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: DAILY,
  play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
};

/** A column the query does not return is named, with the columns it does. */
export const UnknownColumn: Story = {
  args: { date: "nope" },
  decorators: DAILY,
  play: ({ canvas }) => expectAlertNaming(canvas, '"nope"', "order_date"),
};

/** A format code the column cannot take names itself in the alert. */
export const UnknownFmt: Story = {
  args: { valueFmt: "bogus" },
  decorators: DAILY,
  play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
};

/** A query that returns no rows shows "0 rows" at the chart's height. */
export const NoRows: Story = {
  decorators: [withQueryData([DAILY_ORDERS], dbWith([]))],
  play: ({ canvas }) => expectNoRowsFace(canvas),
};
