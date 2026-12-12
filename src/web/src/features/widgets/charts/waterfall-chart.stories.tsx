import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import {
  withQueryData,
  withThemeMode,
} from "../../../../.storybook/decorators";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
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
import { WaterfallChart } from "./waterfall-chart";
import {
  BRIDGE_ROWS,
  REVENUE_BRIDGE,
  type WaterfallOptionProbe,
} from "./waterfall-chart.fixture";
import type { WaterfallChartProps } from "./types";

const BRIDGE_DATA = [withQueryData([REVENUE_BRIDGE], dbWith(BRIDGE_ROWS))];

const meta = {
  title: "Widgets/Charts/WaterfallChart",
  component: WaterfallChart,
  args: {
    data: "revenue_bridge",
    x: "stage",
    y: "amount",
    barType: "kind",
    totalLabel: "Q2 revenue",
  },
} satisfies Meta<WaterfallChartProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The render API a story drives `renderItem` with: a 100 px slot. */
interface RenderApi {
  coord(value: readonly unknown[]): readonly [number, number];
  size(value: readonly unknown[]): readonly [number, number];
}

interface RenderNode {
  readonly type: string;
  readonly style?: {
    readonly fill?: string;
    readonly text?: string;
  };
}

interface RenderSeries {
  readonly type?: string;
  readonly data?: readonly unknown[][];
  readonly renderItem?: (
    params: { readonly dataIndex: number },
    api: RenderApi,
  ) => { readonly children?: readonly RenderNode[] } | undefined;
}

/** A category slot wide enough to fit every fixture label, on a linear axis. */
const FAKE_API: RenderApi = {
  coord: ([, value]) => [
    50,
    200 - Math.min(Number(value) / 1_600_000, 1) * 200,
  ],
  size: () => [100, 0],
};

/** Every node of `type` the custom series draws across its bars. */
function drawnNodes(
  series: RenderSeries | undefined,
  type: string,
): RenderNode[] {
  const render = series?.renderItem;
  if (render === undefined)
    throw new Error("the custom series carries no renderItem");
  const count = series?.data?.length ?? 0;
  return Array.from({ length: count }, (_, dataIndex) =>
    render({ dataIndex }, FAKE_API),
  )
    .flatMap((group) => group?.children ?? [])
    .filter((node) => node.type === type);
}

/** The key row under the plot, read the way a reader reads it. */
function keyLabels(canvas: {
  getAllByRole: (role: string) => HTMLElement[];
}): string[] {
  return canvas.getAllByRole("listitem").map((item) => item.textContent ?? "");
}

/** The whole bridge: an opening total, four moves and the chart's own close. */
export const Bridge: Story = {
  decorators: BRIDGE_DATA,
  play: async ({ canvas, canvasElement }) => {
    const host = await readyHost(canvasElement);
    expect(host).toHaveAttribute(
      "aria-label",
      "waterfall chart of amount by stage",
    );
    const option = await appliedOption<WaterfallOptionProbe>(canvasElement);
    const series = option.series?.[0] as RenderSeries | undefined;
    expect(series?.type).toBe("custom");
    // [x, start, end] — the opening total stands on zero, each move starts
    // where the last ended, and the chart appends the closing bar itself.
    expect(series?.data?.[0]).toEqual(["Q1 revenue", 0, 1_200_000]);
    expect(series?.data?.[1]).toEqual(["New customers", 1_200_000, 1_464_000]);
    expect(series?.data?.at(-1)).toEqual(["Q2 revenue", 0, 1_464_000]);
    // The tooltip names the kind, the change and the running total; the
    // default format compacts the figures, so `Formats` pins the text.
    const tooltip = tooltipFormatter({ tooltip: option.tooltip?.[0] });
    expect(tooltip([{ dataIndex: 1 }])).toContain("New customers");
    expect(tooltip([{ dataIndex: 1 }])).toContain("Increase:");
    expect(tooltip([{ dataIndex: 1 }])).toContain("Running total:");
    expect(tooltip([{ dataIndex: 5 }])).toContain("Total (computed)");
    expect(keyLabels(canvas)).toEqual(["Increase", "Decrease", "Total"]);
  },
};

/** Bars and connectors only: `labels={false}` drops the value labels. */
export const LabelsOff: Story = {
  args: { labels: false },
  decorators: BRIDGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<WaterfallOptionProbe>(canvasElement);
    const series = option.series?.[0] as RenderSeries | undefined;
    expect(drawnNodes(series, "text")).toHaveLength(0);
    expect(drawnNodes(series, "rect").length).toBeGreaterThan(0);
  },
};

/** No guide between bars: `connectors={false}` leaves the bars alone. */
export const ConnectorsOff: Story = {
  args: { connectors: false },
  decorators: BRIDGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<WaterfallOptionProbe>(canvasElement);
    const series = option.series?.[0] as RenderSeries | undefined;
    expect(drawnNodes(series, "line")).toHaveLength(0);
    expect(drawnNodes(series, "rect").length).toBeGreaterThan(0);
  },
};

/** `seriesColors` repaints the kinds by the label they read, key row included. */
export const KindColours: Story = {
  args: {
    seriesColors: {
      Increase: "#102030",
      Decrease: "#405060",
      Total: "#708090",
    },
  },
  decorators: BRIDGE_DATA,
  play: async ({ canvas, canvasElement }) => {
    const option = await appliedOption<WaterfallOptionProbe>(canvasElement);
    const series = option.series?.[0] as RenderSeries | undefined;
    const fills = drawnNodes(series, "rect").map((node) => node.style?.fill);
    expect(fills[0]).toBe("#708090");
    expect(fills[1]).toBe("#102030");
    expect(fills[3]).toBe("#405060");
    const swatches = canvas
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[aria-hidden]") as HTMLElement);
    await expect(swatches[0]).toHaveStyle({ backgroundColor: "#102030" });
    await expect(swatches[1]).toHaveStyle({ backgroundColor: "#405060" });
    await expect(swatches[2]).toHaveStyle({ backgroundColor: "#708090" });
  },
};

/** A `totals` label marks the opening total when the query has no marker column. */
export const TotalsByLabel: Story = {
  args: { barType: undefined, totals: ["Q1 revenue"] },
  decorators: BRIDGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<WaterfallOptionProbe>(canvasElement);
    const series = option.series?.[0] as RenderSeries | undefined;
    // Still absolute from zero, and the run threads from its value.
    expect(series?.data?.[0]).toEqual(["Q1 revenue", 0, 1_200_000]);
    expect(series?.data?.[1]).toEqual(["New customers", 1_200_000, 1_464_000]);
  },
};

/** `yFmt` formats the axis ticks and every tooltip figure. */
export const Formats: Story = {
  args: { yFmt: "num0k" },
  decorators: BRIDGE_DATA,
  play: async ({ canvasElement }) => {
    const option = await appliedOption<WaterfallOptionProbe>(canvasElement);
    const tooltip = tooltipFormatter({ tooltip: option.tooltip?.[0] });
    expect(tooltip([{ dataIndex: 0 }])).toContain("1,200k");
    expect(tooltip([{ dataIndex: 1 }])).toContain("+264k");
  },
};

/** The dark surface paints the key from the dark tokens. */
export const Dark: Story = {
  decorators: [withThemeMode("dark"), ...BRIDGE_DATA],
  play: async ({ canvas, canvasElement }) => {
    await expectDarkTheme(canvasElement);
    const swatch = canvas
      .getAllByRole("listitem")[0]
      ?.querySelector("[aria-hidden]") as HTMLElement;
    await expect(swatch).toHaveStyle({
      backgroundColor: DARK_CHART_TOKENS.positive,
    });
  },
};

/** The light surface paints the key from the light tokens. */
export const Light: Story = {
  decorators: BRIDGE_DATA,
  play: async ({ canvas }) => {
    const swatch = canvas
      .getAllByRole("listitem")[1]
      ?.querySelector("[aria-hidden]") as HTMLElement;
    await expect(swatch).toHaveStyle({
      backgroundColor: LIGHT_CHART_TOKENS.negative,
    });
  },
};

/** `renderer="svg"` draws SVG instead of a canvas. */
export const SvgRenderer: Story = {
  args: { renderer: "svg" },
  decorators: BRIDGE_DATA,
  play: ({ canvasElement }) => expectSvgHost(canvasElement),
};

/** `title` heads the chart and `subtitle` sits under it, above the plot. */
export const TitleAndSubtitle: Story = {
  args: { title: "Revenue bridge", subtitle: "Q1 to Q2, in dollars" },
  decorators: BRIDGE_DATA,
  play: ({ canvas }) =>
    expectHeading(canvas, "Revenue bridge", "Q1 to Q2, in dollars"),
};

/** `height` sets the chart's height in pixels. */
export const Height: Story = {
  args: { height: 180 },
  decorators: BRIDGE_DATA,
  play: ({ canvasElement }) => expectHostHeight(canvasElement, 180),
};

/** A `data` naming no fence alerts in the chart's place. */
export const UnknownName: Story = {
  args: { data: "ghost" },
  decorators: BRIDGE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, "ghost"),
};

/** A column the query does not return is named, with the columns it does. */
export const UnknownColumn: Story = {
  args: { y: "nope" },
  decorators: BRIDGE_DATA,
  play: ({ canvas }) =>
    expectAlertNaming(canvas, '"nope"', "stage, amount, kind"),
};

/** A format code the column cannot take names itself in the alert. */
export const UnknownFmt: Story = {
  args: { yFmt: "bogus" },
  decorators: BRIDGE_DATA,
  play: ({ canvas }) => expectAlertNaming(canvas, 'fmt="bogus"'),
};

/** A query that returns no rows shows "0 rows" and no key row. */
export const NoRows: Story = {
  decorators: [withQueryData([REVENUE_BRIDGE], dbWith([]))],
  play: async ({ canvas }) => {
    await expectNoRowsFace(canvas);
    // A key naming kinds over an empty plot would claim bars that are not there.
    expect(canvas.queryByRole("list")).toBeNull();
  },
};
