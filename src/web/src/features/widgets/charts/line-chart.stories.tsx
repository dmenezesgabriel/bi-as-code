import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withFilteredData,
  withQueryData,
} from "../../../../.storybook/decorators";
import { FakeDuckDb } from "../../data/fake-duckdb";
import { LineChart } from "./line-chart";
import { ReferenceArea, ReferenceLine, ReferencePoint } from "./reference-tags";
import {
  TREND_ROWS,
  WEEKLY_TREND,
  appliedOption,
  dbWith,
  readyHost,
} from "./series-chart.fixture";
import { expectAlertNaming } from "./series-chart-plays.fixture";
import { SERIES_DOC_STORIES } from "./series-chart-doc-stories.fixture";
import {
  expectLegendSeries,
  expectSeriesNames,
} from "./series-chart-plays.fixture";
import type { SeriesChartProps } from "./types";

const meta = {
  title: "Widgets/Charts/LineChart",
  component: LineChart,
  args: { data: "weekly_trend", x: "week", y: "orders" },
} satisfies Meta<SeriesChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The demo shape: a line per region over weeks — numeric x on a
 * continuous axis, legend on with more than one series. */
export const MultiSeries: Story = {
  args: { series: "region" },
  decorators: [withQueryData([WEEKLY_TREND], dbWith(TREND_ROWS))],
  play: async ({ canvasElement }) => {
    const option = await expectLegendSeries(canvasElement, ["North", "South"]);
    expect(option.series?.every((s) => s.type === "line")).toBe(true);
  },
};

/** A DATE x arrives as UTC-midnight `Date`s: the axis turns `time` and
 * ticks on the UTC clock, so a week starts on its own day for every
 * viewer. */
export const DateAxis: Story = {
  args: { series: "region" },
  decorators: [
    withQueryData(
      [WEEKLY_TREND],
      dbWith(
        [5, 12, 19].flatMap((day, i) => [
          {
            week: new Date(Date.UTC(2026, 0, day)),
            region: "North",
            orders: 40 + i,
          },
          {
            week: new Date(Date.UTC(2026, 0, day)),
            region: "South",
            orders: 30 + i,
          },
        ]),
      ),
    ),
  ],
  play: async ({ canvasElement }) => {
    const option = await appliedOption<{
      useUTC?: boolean;
      xAxis?: { type?: string }[];
    }>(canvasElement);
    expect(option.xAxis?.[0]?.type).toBe("time");
    expect(option.useUTC).toBe(true);
  },
};

/** `filters="region"` wraps the fence's sql with the page filter's bound
 * predicate — `?region=North` seeds the filter; a single series also means
 * the legend drops. */
export const Filtered: Story = {
  args: { series: "region", filters: "region" },
  decorators: [withFilteredData([WEEKLY_TREND], TREND_ROWS, "region", "North")],
  play: async ({ canvasElement }) => {
    const option = await expectSeriesNames(canvasElement, ["North"]);
    expect(option.legend ?? []).toHaveLength(0);
  },
};

export const LineFromQuery = SERIES_DOC_STORIES.FromQuery;
export const SeveralMeasures = SERIES_DOC_STORIES.SeveralMeasures;
export const Stacked = SERIES_DOC_STORIES.Stacked;
export const StackedToPercent = SERIES_DOC_STORIES.StackedToPercent;
export const Labeled = SERIES_DOC_STORIES.Labeled;
export const LabelFormat = SERIES_DOC_STORIES.LabelFormat;
export const Color = SERIES_DOC_STORIES.Color;
export const SeriesColors = SERIES_DOC_STORIES.SeriesColors;
export const XFormat = SERIES_DOC_STORIES.XFormat;
export const YFormat = SERIES_DOC_STORIES.YFormat;
export const TitleAndSubtitle = SERIES_DOC_STORIES.TitleAndSubtitle;
export const AxisTitles = SERIES_DOC_STORIES.AxisTitles;
export const NoLegend = SERIES_DOC_STORIES.NoLegend;
export const Height = SERIES_DOC_STORIES.Height;
export const SvgRenderer = SERIES_DOC_STORIES.SvgRenderer;
export const SelectCrossfilter = SERIES_DOC_STORIES.SelectCrossfilter;
export const UnknownName = SERIES_DOC_STORIES.UnknownName;
export const UnknownColumn = SERIES_DOC_STORIES.UnknownColumn;
export const UnknownFmt = SERIES_DOC_STORIES.UnknownFmt;
export const NoRows = SERIES_DOC_STORIES.NoRows;

/** The trend fence every reference story draws over. */
const REFERENCE_DATA = [withQueryData([WEEKLY_TREND], dbWith(TREND_ROWS))];

/** A target fence a reference reads by name — one row, two columns. */
const TARGETS = { name: "targets", sql: "select target, name from targets" };

/** The target fence's row, answered only for the targets query. */
function dbWithTargets(): FakeDuckDb {
  return FakeDuckDb.withRowsWhen(TREND_ROWS, (sql) =>
    sql.includes("from targets") ? [{ target: 300, name: "Stretch" }] : null,
  );
}

interface ReferenceSeriesProbe {
  readonly type?: string;
  readonly silent?: boolean;
  readonly yAxisIndex?: number;
  readonly markLine?: {
    readonly data?: readonly unknown[];
    readonly label?: { readonly formatter?: () => string };
  };
  readonly markArea?: { readonly data?: readonly unknown[] };
  readonly markPoint?: { readonly data?: readonly unknown[] };
}

interface ReferenceOptionProbe {
  readonly series?: readonly ReferenceSeriesProbe[];
  readonly yAxis?: readonly {
    readonly max?: number | ((extent: { min: number; max: number }) => number);
  }[];
}

/** The applied option's reference overlay — the last series a mark adds. */
async function overlayOf(root: ParentNode): Promise<ReferenceSeriesProbe> {
  const option = await appliedOption<ReferenceOptionProbe>(root);
  const overlay = option.series?.at(-1);
  if (overlay === undefined) throw new Error("no series in the applied option");
  return overlay;
}

/** The first value axis's resolved maximum, callback or result. */
async function axisMax(
  root: ParentNode,
  extent: { min: number; max: number },
): Promise<number | undefined> {
  const option = await appliedOption<ReferenceOptionProbe>(root);
  const max = option.yAxis?.[0]?.max;
  return typeof max === "function" ? max(extent) : max;
}

/** A horizontal target inside the data's range. */
export const TargetLine: Story = {
  args: { children: <ReferenceLine y={120} label="Plan" fmt="num0" /> },
  decorators: REFERENCE_DATA,
  play: async ({ canvasElement }) => {
    const overlay = await overlayOf(canvasElement);
    expect(overlay.silent).toBe(true);
    expect(overlay.markLine?.data).toMatchObject([{ yAxis: 120 }]);
    expect(overlay.markLine?.label?.formatter?.()).toBe("Plan (120)");
    const host = await readyHost(canvasElement);
    expect(host.getAttribute("aria-label")).toContain("with Plan at 120");
  },
};

/** A target above every point still draws: the axis widens to include it. */
export const TargetAboveRange: Story = {
  args: { children: <ReferenceLine y={300} label="Stretch" fmt="num0" /> },
  decorators: REFERENCE_DATA,
  play: async ({ canvasElement }) => {
    expect(await axisMax(canvasElement, { min: 0, max: 140 })).toBe(300);
    const overlay = await overlayOf(canvasElement);
    expect(overlay.markLine?.data).toMatchObject([{ yAxis: 300 }]);
  },
};

/** A vertical line at one x, labelled without the value beside it. */
export const VerticalLine: Story = {
  args: {
    children: <ReferenceLine x={2} label="Midpoint" hideValue />,
  },
  decorators: REFERENCE_DATA,
  play: async ({ canvasElement }) => {
    const overlay = await overlayOf(canvasElement);
    expect(overlay.markLine?.data).toMatchObject([{ xAxis: 2 }]);
    expect(overlay.markLine?.label?.formatter?.()).toBe("Midpoint");
  },
};

/** A normal band across the plot, tinted so it reads as a region. */
export const Band: Story = {
  args: {
    children: <ReferenceArea yMin={100} yMax={120} label="Normal band" />,
  },
  decorators: REFERENCE_DATA,
  play: async ({ canvasElement }) => {
    const overlay = await overlayOf(canvasElement);
    expect(overlay.markArea?.data).toMatchObject([
      [{ yAxis: 100 }, { yAxis: 120 }],
    ]);
  },
};

/** One annotated point at a data-space coordinate. */
export const Point: Story = {
  args: {
    children: <ReferencePoint x={2} y={125} label="Launch" />,
  },
  decorators: REFERENCE_DATA,
  play: async ({ canvasElement }) => {
    const overlay = await overlayOf(canvasElement);
    expect(overlay.markPoint?.data).toMatchObject([{ coord: [2, 125] }]);
  },
};

/** A target read from another fence: one mark per row of `targets`. */
export const ReferenceFromData: Story = {
  args: {
    children: (
      <ReferenceLine data="targets" y="target" label="name" fmt="num0" />
    ),
  },
  decorators: [withQueryData([WEEKLY_TREND, TARGETS], dbWithTargets())],
  play: async ({ canvasElement }) => {
    const overlay = await overlayOf(canvasElement);
    expect(overlay.markLine?.data).toMatchObject([{ yAxis: 300 }]);
    expect(overlay.markLine?.label?.formatter?.()).toBe("Stretch (300)");
  },
};

/** A reference that names no coordinate reports itself where the plot would be. */
export const MissingCoordinates: Story = {
  args: { children: <ReferenceLine label="Nowhere" /> },
  decorators: REFERENCE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, "<ReferenceLine>"),
};
