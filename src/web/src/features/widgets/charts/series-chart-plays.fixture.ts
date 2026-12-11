import { expect } from "storybook/test";
import {
  withPageFilters,
  withQueryData,
} from "../../../../.storybook/decorators";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import {
  OPTS,
  ORDERS_REGIONAL,
  REGIONAL_ROWS,
  appliedOption,
  dbSelectable,
  dbWith,
  readyHost,
} from "./series-chart.fixture";

/** A format-code probe: a formatter the applied option carries. */
interface FormatterProbe {
  formatter?: (value: number) => string;
}

/** The chart's series names, in legend order; returns the option for a follow-up check. */
export async function expectSeriesNames(
  root: ParentNode,
  names: string[],
): Promise<{
  series?: { name?: string; type?: string }[];
  legend?: unknown[];
}> {
  const option = await appliedOption<{
    series?: { name?: string; type?: string }[];
    legend?: unknown[];
  }>(root);
  expect(option.series?.map((s) => s.name)).toEqual(names);
  return option;
}

/**
 * A multi-series chart names its series in one legend. Returns the option so
 * a chart family can add its own mark assertion (a line's `type`, an area's
 * `areaStyle`) without reading the instance twice.
 */
export async function expectLegendSeries(
  root: ParentNode,
  names: string[],
): Promise<{
  series?: { name?: string; type?: string }[];
  legend?: unknown[];
}> {
  const option = await expectSeriesNames(root, names);
  expect(option.legend?.length).toBeGreaterThan(0);
  return option;
}

/** The chart host draws a canvas and carries its accessible name. */
export async function expectCanvasLabel(
  root: ParentNode,
  label: string,
): Promise<void> {
  const host = await readyHost(root);
  expect(host.querySelector("canvas")).not.toBeNull();
  expect(host).toHaveAttribute("aria-label", label);
}

/** One series holding `points` data items — a query's rows drawn once. */
export async function expectSinglePlainSeries(
  root: ParentNode,
  points: number,
): Promise<void> {
  const option = await appliedOption<{ series?: { data?: unknown[] }[] }>(root);
  expect(option.series).toHaveLength(1);
  expect(option.series?.[0]?.data).toHaveLength(points);
}

/** A list `y` draws each column as its own unstacked series, named in one legend. */
export async function expectMeasureSeries(
  root: ParentNode,
  names: string[],
): Promise<void> {
  const option = await appliedOption<{
    series?: { name?: string; stack?: string }[];
    legend?: unknown[];
  }>(root);
  expect(option.series?.map((s) => s.name)).toEqual(names);
  expect(option.series?.every((s) => s.stack === undefined)).toBe(true);
  expect(option.legend).toHaveLength(1);
}

/** `stacked="100%"` pins the value axis to 0–1. */
export async function expectSharesAxis(root: ParentNode): Promise<void> {
  const option = await appliedOption<{ yAxis?: { max?: number }[] }>(root);
  expect(option.yAxis?.[0]?.max).toBe(1);
}

/** `labelsFmt` leaves labels shown with a formatter of their own. */
export async function expectLabelFormatter(root: ParentNode): Promise<void> {
  const option = await appliedOption<{
    series?: { label?: FormatterProbe & { show?: boolean } }[];
  }>(root);
  expect(option.series?.[0]?.label?.show).toBe(true);
  expect(option.series?.[0]?.label?.formatter).toBeDefined();
}

/** `xFmt="id"` prints a numeric x whole: the number axis would group 1234 as 1,234. */
export async function expectWholeNumberXAxis(root: ParentNode): Promise<void> {
  const option = await appliedOption<{
    xAxis?: { axisLabel?: FormatterProbe }[];
  }>(root);
  expect(option.xAxis?.[0]?.axisLabel?.formatter?.(1234)).toBe("1234");
}

/** `yFmt="usd0"` formats the value axis' ticks. */
export async function expectUsdAxisTicks(root: ParentNode): Promise<void> {
  const option = await appliedOption<{
    yAxis?: { axisLabel?: FormatterProbe }[];
  }>(root);
  expect(option.yAxis?.[0]?.axisLabel?.formatter?.(4000)).toBe("$4,000");
}

/** The chart's error alert names every one of `terms`. */
export async function expectAlertNaming(
  canvas: { findByRole: (role: string) => Promise<HTMLElement> },
  ...terms: string[]
): Promise<void> {
  const alert = await canvas.findByRole("alert");
  for (const term of terms) await expect(alert).toHaveTextContent(term);
}

/** The chart repainted on the dark surface, with the dark theme's host. */
export async function expectDarkTheme(
  canvasElement: HTMLElement,
): Promise<void> {
  const host = await readyHost(canvasElement);
  await expect(host).toHaveAttribute("data-echarts-theme", "dark");
}

/** A query with no rows draws "0 rows" in the chart's place. */
export async function expectNoRowsFace(canvas: {
  findByText: (text: string) => Promise<HTMLElement>;
}): Promise<void> {
  await expect(await canvas.findByText("0 rows")).toBeInTheDocument();
}

/** `labels` leaves the first series' point labels shown. */
export async function expectLabelsShown(root: ParentNode): Promise<void> {
  const option = await appliedOption<{
    series?: { label?: { show?: boolean } }[];
  }>(root);
  expect(option.series?.[0]?.label?.show).toBe(true);
}

/** `stacked` draws every series as `type` on the one shared `total` stack. */
export async function expectTotalStack(
  root: ParentNode,
  type: string,
): Promise<void> {
  const option = await appliedOption<{
    series?: { type?: string; stack?: string }[];
  }>(root);
  expect(option.series?.every((s) => s.type === type)).toBe(true);
  expect(option.series?.every((s) => s.stack === "total")).toBe(true);
}

/** An area chart shades every series under its line: each carries an `areaStyle`. */
export async function expectAreaFilled(root: ParentNode): Promise<void> {
  const option = await appliedOption<{
    series?: { areaStyle?: unknown }[];
  }>(root);
  expect(option.series?.length).toBeGreaterThan(0);
  expect(option.series?.every((s) => s.areaStyle !== undefined)).toBe(true);
}

/** The `select="crossfilter"` scene: a regional chart fence plus the `opts` consumer fence. */
export const REGIONAL_CROSSFILTER_DECORATORS = [
  withQueryData([ORDERS_REGIONAL, OPTS], dbSelectable("region", REGIONAL_ROWS)),
  withPageFilters(new FakeFilterUrlPort("")),
];

/** The `orders` fence answering with no rows — the "0 rows" face's scene. */
export const NO_ROWS_DATA = [withQueryData([ORDERS_REGIONAL], dbWith([]))];
