import { expect } from "vitest";
import type { Row } from "../../data/types";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { toRadial } from "./to-radial";
import type {
  ChartOption,
  ChartTokens,
  RadialChartProps,
  RadialModel,
} from "./types";

/** Three checkout stages × two channels — one radial series per channel. */
export const RADIAL_CHANNEL_ROWS: readonly Row[] = [
  { stage: "Visited", channel: "Direct", orders: 400 },
  { stage: "Cart", channel: "Direct", orders: 200 },
  { stage: "Checkout", channel: "Direct", orders: 80 },
  { stage: "Visited", channel: "Email", orders: 120 },
  { stage: "Cart", channel: "Email", orders: 60 },
  { stage: "Checkout", channel: "Email", orders: 20 },
];

export const RADIAL_PROPS = {
  data: "funnel",
  category: "stage",
  value: "orders",
} as const;

export const RADIAL_SPLIT_PROPS = {
  ...RADIAL_PROPS,
  series: "channel",
} as const;

/** One category per entry, in SQL order, with a rising measure. */
export function radialRowsWithCategories(count: number): readonly Row[] {
  return Array.from({ length: count }, (_, position) => ({
    stage: `Stage ${position + 1}`,
    orders: position + 1,
  }));
}

/** Projects rows the way the widget does, spec from the chart's bindings. */
function radialModelFor(
  props: RadialChartProps,
  rows: readonly Row[] = RADIAL_CHANNEL_ROWS,
): RadialModel {
  return toRadial(
    rows,
    props.series === undefined
      ? { category: props.category, value: props.value }
      : {
          category: props.category,
          value: props.value,
          series: props.series,
        },
  );
}

/** Builds an option through the projection, the way the widget does. */
export function radialOption<P extends RadialChartProps, T>(
  build: (model: RadialModel, props: P, tokens: ChartTokens) => ChartOption,
  props: P,
  rows: readonly Row[] = RADIAL_CHANNEL_ROWS,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
): T {
  return build(radialModelFor(props, rows), props, tokens) as T;
}

/**
 * Proves the legend follows the `series` binding: on when the author asks
 * or the column is bound, off when neither holds.
 *
 * @example
 * expectLegendFollowsSeries((props) => option(props));
 */
export function expectLegendFollowsSeries(
  build: (props: RadialChartProps) => unknown,
): void {
  expect(legendTop(build(RADIAL_SPLIT_PROPS))).toBe(0);
  expect(legendTop(build(RADIAL_PROPS))).toBeUndefined();
  expect(legendTop(build({ ...RADIAL_PROPS, legend: true }))).toBe(0);
  expect(
    legendTop(build({ ...RADIAL_SPLIT_PROPS, legend: false })),
  ).toBeUndefined();
}

/**
 * Proves the chart's axis-name formatter wraps at the line width, keeps a
 * short word whole and elides a single word wider than a line — the same
 * rule for the radar grid and the polar ring.
 *
 * @example
 * expectAxisNamesWrapped((props, rows) => option(props, rows).radar?.axisName?.formatter);
 */
export function expectAxisNamesWrapped(
  formatterOf: (
    props: RadialChartProps,
    rows: readonly Row[],
  ) => ((name?: string) => string) | undefined,
): void {
  const rows: readonly Row[] = [
    { stage: "Viewed a product", orders: 4 },
    { stage: "a".repeat(25), orders: 6 },
    { stage: "Cart", orders: 8 },
  ];
  const formatter = formatterOf(RADIAL_PROPS, rows);
  expect(formatter?.("Viewed a product")).toBe("Viewed a\nproduct");
  expect(formatter?.("a".repeat(25))).toBe(`${"a".repeat(9)}\u2026`);
  expect(formatter?.("Cart")).toBe("Cart");
}

/** The legend row's top offset, or `undefined` when the legend is off. */
function legendTop(option: unknown): unknown {
  return (option as { legend?: { top?: number } }).legend?.top;
}

/**
 * Proves a bad `valueFmt` throws on the error face before any row exists —
 * an empty result still probes `0`, so a typo never waits for data.
 *
 * @example
 * expectBadValueFormatRejected((props, rows) => option(props, rows));
 */
export function expectBadValueFormatRejected(
  build: (props: RadialChartProps, rows: readonly Row[]) => unknown,
): void {
  expect(() => build({ ...RADIAL_PROPS, valueFmt: "bogus" }, [])).toThrow(
    FormatError,
  );
  expect(() => build({ ...RADIAL_PROPS, valueFmt: "bogus" }, [])).toThrow(
    /fmt="bogus"/,
  );
}
