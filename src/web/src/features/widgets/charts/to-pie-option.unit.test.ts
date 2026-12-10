import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { FormatError } from "../value/types";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { ariaDescription } from "./series-chart.fixture";
import { toCategoryShares } from "./to-category-shares";
import { toPieOption } from "./to-pie-option";
import type { ChartOption, ChartTokens, PieChartProps } from "./types";

const CHANNEL_ROWS: readonly Row[] = [
  { channel: "Direct", orders: 163 },
  { channel: "Marketplace", orders: 120 },
  { channel: "Partner", orders: 72 },
];

const PROPS = {
  data: "channel_mix",
  category: "channel",
  value: "orders",
} as const;

interface PieSeries {
  readonly type?: string;
  readonly name?: string;
  readonly radius?: readonly unknown[];
  readonly center?: readonly unknown[];
  readonly avoidLabelOverlap?: boolean;
  readonly label?: {
    readonly show?: boolean;
    readonly position?: string;
    readonly color?: string;
  };
  readonly labelLine?: { readonly show?: boolean };
  readonly labelLayout?: { readonly hideOverlap?: boolean };
  readonly data?: readonly {
    readonly name?: string;
    readonly value?: number;
    readonly itemStyle?: { readonly color?: string };
  }[];
}

interface PieOptionProbe {
  readonly series?: readonly PieSeries[];
  readonly legend?: { readonly top?: number };
  readonly tooltip?: {
    readonly trigger?: string;
    readonly formatter?: (param: unknown) => string;
  };
}

function probe(
  props: PieChartProps = PROPS,
  rows: readonly Row[] = CHANNEL_ROWS,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
): PieOptionProbe {
  return toPieOption(
    toCategoryShares(rows, { category: props.category, value: props.value }),
    props,
    tokens,
  ) as PieOptionProbe;
}

function pieSeries(option: PieOptionProbe): PieSeries {
  const first = option.series?.[0];
  if (!first) throw new Error("pie series missing");
  return first;
}

describe("toPieOption", () => {
  it("draws one pie series over the shares in query order", () => {
    const series = pieSeries(probe());

    expect(series.type).toBe("pie");
    expect(series.name).toBe("channel");
    expect(series.avoidLabelOverlap).toBe(true);
    expect(series.data).toEqual([
      {
        name: "Direct",
        value: 163,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
      },
      {
        name: "Marketplace",
        value: 120,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
      },
      {
        name: "Partner",
        value: 72,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[2] },
      },
    ]);
  });

  it("draws a full pie by default and a donut from innerRadius", () => {
    expect(pieSeries(probe()).radius).toEqual([0, "70%"]);
    expect(pieSeries(probe({ ...PROPS, innerRadius: 55 })).radius).toEqual([
      55,
      "70%",
    ]);
  });

  it("clamps a negative innerRadius to a full pie", () => {
    expect(pieSeries(probe({ ...PROPS, innerRadius: -10 })).radius).toEqual([
      0,
      "70%",
    ]);
  });

  it("moves the slice names into the legend by default", () => {
    const option = probe();

    expect(pieSeries(option).label?.show).toBe(false);
    expect(pieSeries(option).labelLine?.show).toBe(false);
    expect(option.legend).toMatchObject({ top: 0 });
    // The plot shifts down to clear the legend row it no longer labels.
    expect(pieSeries(option).center).toEqual(["50%", "56%"]);
  });

  it("labels the slices outside, in the mode's muted text, when the legend is off", () => {
    const option = probe({ ...PROPS, legend: false });
    const series = pieSeries(option);

    expect(option.legend).toBeUndefined();
    expect(series.label).toMatchObject({
      show: true,
      position: "outside",
      color: LIGHT_CHART_TOKENS.mutedForeground,
    });
    expect(series.labelLine?.show).toBe(true);
    expect(series.labelLayout).toEqual({ hideOverlap: true });
    expect(series.center).toEqual(["50%", "50%"]);
  });

  it("keeps the outside labels on the dark mode's muted text", () => {
    const series = pieSeries(
      probe({ ...PROPS, legend: false }, CHANNEL_ROWS, DARK_CHART_TOKENS),
    );

    expect(series.label?.color).toBe(DARK_CHART_TOKENS.mutedForeground);
  });

  it("shrinks the plot for outside labels and clamps at the readable floor", () => {
    expect(pieSeries(probe({ ...PROPS, legend: false })).radius).toEqual([
      0,
      "65.5%",
    ]);
    const longName = probe({ ...PROPS, legend: false }, [
      { channel: "A very long channel name here", orders: 10 },
    ]);
    expect(pieSeries(longName).radius).toEqual([0, "45%"]);
  });

  it("repaints named slices through seriesColors, leaving the rest on the palette", () => {
    const series = pieSeries(
      probe({ ...PROPS, seriesColors: { Marketplace: "#ff0000" } }),
    );

    expect(series.data?.[1]).toEqual({
      name: "Marketplace",
      value: 120,
      itemStyle: { color: "#ff0000" },
    });
    expect(series.data?.[0]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.series[0],
    });
  });

  it("keeps a slice's colour when another slice drops out of the query", () => {
    const whole = probe();
    const narrowed = probe({ ...PROPS }, [
      { channel: "Marketplace", orders: 120 },
      { channel: "Partner", orders: 72 },
    ]);
    const withDomain = toPieOption(
      toCategoryShares(
        [
          { channel: "Marketplace", orders: 120 },
          { channel: "Partner", orders: 72 },
        ],
        { category: PROPS.category, value: PROPS.value },
      ),
      PROPS,
      LIGHT_CHART_TOKENS,
      toCategoryShares(CHANNEL_ROWS, {
        category: PROPS.category,
        value: PROPS.value,
      }),
    ) as PieOptionProbe;
    const narrowedSeries = withDomain.series?.[0]?.data;

    // Without the full name list a dropped slice shifts every later slot;
    // with it, Marketplace keeps its second colour and Partner its third.
    expect(narrowed.series?.[0]?.data?.[0]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.series[0],
    });
    expect(narrowedSeries?.[0]?.itemStyle).toEqual(
      whole.series?.[0]?.data?.[1]?.itemStyle,
    );
    expect(narrowedSeries?.[1]?.itemStyle).toEqual(
      whole.series?.[0]?.data?.[2]?.itemStyle,
    );
  });

  it("reads a slice on hover as its name, value and share of the whole", () => {
    const option = probe({ ...PROPS, valueFmt: "num0" });

    expect(option.tooltip?.trigger).toBe("item");
    expect(option.tooltip?.formatter?.({ name: "Direct", value: 163 })).toBe(
      "Direct<br/>orders: 163 (45.9%)",
    );
  });

  it("escapes a category name in the tooltip — cells are data", () => {
    const formatter = probe().tooltip?.formatter;

    expect(formatter?.({ name: "<Direct>", value: 163 })).toBe(
      "&lt;Direct&gt;<br/>orders: 163 (45.9%)",
    );
  });

  it("describes a pie, and a donut past an inner radius, for aria", () => {
    expect(ariaDescription(probe() as ChartOption)).toBe(
      "pie chart of orders by channel",
    );
    expect(
      ariaDescription(probe({ ...PROPS, innerRadius: 55 }) as ChartOption),
    ).toBe("donut chart of orders by channel");
  });

  it("builds the option for an empty result — the widget shows the empty face", () => {
    const option = probe(PROPS, []);

    expect(pieSeries(option).data).toEqual([]);
    expect(pieSeries(option).radius).toEqual([0, "70%"]);
    expect(option.tooltip?.formatter?.({ name: "Direct", value: 0 })).toBe(
      "Direct<br/>orders: 0 (0.0%)",
    );
  });

  it("fails a bad valueFmt at option-build time, before the canvas paints", () => {
    expect(() => probe({ ...PROPS, valueFmt: "bogus" })).toThrow(FormatError);
  });
});
