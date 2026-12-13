import type { ReactElement } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import {
  withFilteredData,
  withPageFilters,
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { Table } from "../table/table";
import { ComboChart } from "./combo-chart";
import { ReferenceLine } from "./reference-tags";
import {
  COMBO_MEASURES,
  QUARTER_MARGIN,
  QUARTER_OPTS,
  QUARTER_OPTS_ROWS,
  QUARTER_ROWS,
  type ComboOptionProbe,
} from "./combo-chart.fixture";
import {
  appliedOption,
  brushMarks,
  clickMark,
  crossfilterScene,
  dbSelectable,
  dbWith,
  expectHeading,
  expectHostHeight,
  expectNoLegend,
  expectSvgHost,
  legendToggle,
  tooltipFormatter,
} from "./series-chart.fixture";
import {
  expectAlertNaming,
  expectCanvasLabel,
  expectDarkTheme,
  expectNoRowsFace,
} from "./series-chart-plays.fixture";
import type { ComboChartProps } from "./types";

const DATA = [withQueryData([QUARTER_MARGIN], dbWith(QUARTER_ROWS))];

/**
 * The cross-filter scene: the combo's own fence answers all four quarters,
 * the `opts` consumer fence answers the rows a published `quarter` clause
 * keeps — a point clause one row, a brushed category interval two.
 */
const CROSSFILTER = [
  withQueryData(
    [QUARTER_MARGIN, QUARTER_OPTS],
    dbSelectable("quarter", QUARTER_ROWS, QUARTER_OPTS_ROWS),
  ),
  withPageFilters(new FakeFilterUrlPort("")),
];

const meta = {
  title: "Widgets/Charts/ComboChart",
  component: ComboChart,
  args: {
    data: "quarterly_margin",
    x: "quarter",
    measures: COMBO_MEASURES,
  },
} satisfies Meta<ComboChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The scene's body: the publishing combo above a table that consumes its `quarter` clauses. */
function CrossfilterScene(args: ComboChartProps): ReactElement {
  return (
    <>
      <ComboChart {...args} />
      <Table data="opts" filters="quarter" />
    </>
  );
}

/** The page's shape: revenue bars on the left axis against a margin line on the right, one legend. */
export const BarsAndLine: Story = {
  decorators: DATA,
  play: async ({ canvasElement }) => {
    await expectCanvasLabel(
      canvasElement,
      "combo chart of revenue, margin by quarter, margin on the second axis",
    );
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series?.map((series) => series.name)).toEqual([
      "revenue",
      "margin",
    ]);
    expect(option.series?.[0]?.type).toBe("bar");
    expect(option.series?.[0]?.yAxisIndex).toBe(0);
    expect(option.series?.[0]?.data?.[1]).toEqual(["Q2", 1_464_000]);
    expect(option.series?.[1]?.type).toBe("line");
    expect(option.series?.[1]?.yAxisIndex).toBe(1);
    expect(option.series?.[1]?.data?.[1]).toEqual(["Q2", 0.35]);
    expect(option.yAxis?.[1]).toMatchObject({ position: "right" });
    expect(option.legend).toHaveLength(1);
    // The right axis' labels need their gutter: the grid reserves it.
    expect(option.grid?.[0]?.right).toBe(66);
    expect(option.xAxis?.[0]?.type).toBe("category");
  },
};

/** One measure draws no legend — there is nothing to tell apart. */
export const SingleMeasure: Story = {
  args: { measures: [{ y: "revenue", mark: "bar" }] },
  decorators: DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series).toHaveLength(1);
    await expectNoLegend(canvasElement);
  },
};

/** An `area` measure is a filled line — the engine's `line` type plus `areaStyle`. */
export const AreaMark: Story = {
  args: { measures: [{ y: "orders", mark: "area" }] },
  decorators: DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series?.[0]?.type).toBe("line");
    expect(option.series?.[0]?.areaStyle).toBeDefined();
  },
};

/** A `scatter` measure draws its points without a connecting line. */
export const ScatterMark: Story = {
  args: { measures: [{ y: "orders", mark: "scatter" }] },
  decorators: DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series?.[0]?.type).toBe("scatter");
    expect(option.series?.[0]?.symbolSize).toBeGreaterThan(0);
  },
};

/** Each axis takes the first `fmt` declared on it, and each tooltip row its own measure's. */
export const Formats: Story = {
  decorators: DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    const left = option.yAxis?.[0]?.axisLabel?.formatter;
    const right = option.yAxis?.[1]?.axisLabel?.formatter;
    expect(left?.(4000)).toBe("$4,000");
    expect(right?.(0.35)).toBe("35%");
    const html = tooltipFormatter({ tooltip: option.tooltip?.[0] })([
      { seriesName: "revenue", value: ["Q1", 1_200_000] },
      { seriesName: "margin", value: ["Q1", 0.32] },
    ]);
    expect(html).toContain("revenue: $1,200,000");
    expect(html).toContain("margin: 32%");
  },
};

/** `xTitle`/`yTitle`/`y2Title` name the axes, each in its own unit. */
export const AxisTitles: Story = {
  args: { xTitle: "Quarter", yTitle: "Revenue", y2Title: "Margin" },
  decorators: DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.xAxis?.[0]?.name).toBe("Quarter");
    expect(option.yAxis?.[0]?.name).toBe("Revenue");
    expect(option.yAxis?.[1]?.name).toBe("Margin");
  },
};

/** `legend={false}` hides the key while the marks stay. */
export const LegendOff: Story = {
  args: { legend: false },
  decorators: DATA,
  play: ({ canvasElement }) => expectNoLegend(canvasElement),
};

/** `filters="quarter"` wraps the fence's sql with the page filter's bound predicate. */
export const Filtered: Story = {
  args: { filters: "quarter" },
  decorators: [
    withFilteredData([QUARTER_MARGIN], QUARTER_ROWS, "quarter", "Q2"),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(1);
    expect(option.series?.[1]?.data).toHaveLength(1);
  },
};

/**
 * `select="crossfilter"`: a mark click publishes a `quarter = ?` clause — the
 * consumer table re-queries while the publishing chart keeps all four points
 * of both measures, and clicking the same mark again clears.
 */
export const SelectCrossfilter: Story = {
  args: { filters: "quarter", select: "crossfilter" },
  decorators: CROSSFILTER,
  render: CrossfilterScene,
  play: async ({ canvasElement }) => {
    const { host, bodyRows } = await crossfilterScene(canvasElement, 4);

    clickMark(host, 0);
    await waitFor(() => expect(bodyRows()).toBe(1));
    expect(canvasElement.querySelector("tbody")?.textContent).toContain("Q1");
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(4);
    expect(option.series?.[1]?.data).toHaveLength(4);

    clickMark(host, 0);
    await waitFor(() => expect(bodyRows()).toBe(4));
  },
};

/**
 * `select="crossfilter"`: a brush across bars publishes the covered quarters
 * as a list clause — the consumer narrows to them while the combo keeps every
 * point; a brush with no areas clears.
 */
export const SelectCrossfilterBrush: Story = {
  args: { filters: "quarter", select: "crossfilter" },
  decorators: CROSSFILTER,
  render: CrossfilterScene,
  play: async ({ canvasElement }) => {
    const { host, bodyRows } = await crossfilterScene(canvasElement, 4);

    brushMarks(host, [0, 1]);
    await waitFor(() => expect(bodyRows()).toBe(2));
    expect(canvasElement.querySelector("tbody")?.textContent).toContain("Q2");
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.series?.[0]?.data).toHaveLength(4);

    brushMarks(host, undefined);
    await waitFor(() => expect(bodyRows()).toBe(4));
  },
};

/**
 * The legend hides a mark locally and publishes nothing: no `series` column
 * is bound, so a toggle must not narrow the consumer table.
 */
export const LegendTogglesLocally: Story = {
  args: { filters: "quarter", select: "crossfilter" },
  decorators: CROSSFILTER,
  render: CrossfilterScene,
  play: async ({ canvasElement }) => {
    const { host, bodyRows } = await crossfilterScene(canvasElement, 4);

    legendToggle(host, "revenue");
    await waitFor(() => expect(bodyRows()).toBe(4));
    const option = await appliedOption<ComboOptionProbe>(canvasElement);
    expect(option.legend?.[0]?.selected?.revenue).toBe(false);
    expect(option.series).toHaveLength(2);
  },
};

/** The dark surface repaints the host and both axes' labels. */
export const Dark: Story = {
  decorators: [withThemeMode("dark"), ...DATA],
  play: ({ canvasElement }) => expectDarkTheme(canvasElement),
};

/** `renderer="svg"` draws SVG instead of a canvas. */
/** A target on the right axis reads the margin's format, not the revenue's. */
export const SecondAxisTarget: Story = {
  args: {
    measures: COMBO_MEASURES,
    children: <ReferenceLine y={0.9} axis="y2" label="Ceiling" />,
  },
  decorators: DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<{
      series?: readonly {
        yAxisIndex?: number;
        silent?: boolean;
        markLine?: {
          data?: readonly unknown[];
          label?: { formatter?: () => string };
        };
      }[];
    }>(canvasElement);
    const overlay = option.series?.at(-1);
    expect(overlay?.yAxisIndex).toBe(1);
    expect(overlay?.silent).toBe(true);
    expect(overlay?.markLine?.data).toMatchObject([{ yAxis: 0.9 }]);
    expect(overlay?.markLine?.label?.formatter?.()).toBe("Ceiling (90%)");
  },
};

export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: DATA,
  play: ({ canvasElement }) => expectSvgHost(canvasElement),
};

/** `height` sets the chart's height in pixels. */
export const Height: Story = {
  args: { height: 180 },
  decorators: DATA,
  play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
};

/** `title` heads the chart and `subtitle` sits under it, above the plot. */
export const TitleAndSubtitle: Story = {
  args: {
    title: "Revenue and margin",
    subtitle: "Quarterly, margin on the right axis",
  },
  decorators: DATA,
  play: ({ canvas }) =>
    expectHeading(
      canvas,
      "Revenue and margin",
      "Quarterly, margin on the right axis",
    ),
};

/** A `data` naming no fence alerts in the chart's place. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
};

/** A column the query does not return is named, with the columns it does. */
export const UnknownColumn: Story = {
  args: { x: "nope" },
  decorators: DATA,
  play: ({ canvas }) =>
    expectAlertNaming(canvas, '"nope"', "quarter, revenue, margin, orders"),
};

/** A format code the column cannot take names itself in the alert. */
export const UnknownFmt: Story = {
  args: { xFmt: "bogus" },
  decorators: DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
};

/** A query that returns no rows shows "0 rows" at the chart's height. */
export const NoRows: Story = {
  decorators: [withQueryData([QUARTER_MARGIN], dbWith([]))],
  play: ({ canvas }) => expectNoRowsFace(canvas),
};
