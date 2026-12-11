import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { ariaDescription, tooltipFormatter } from "./series-chart.fixture";
import { toRadial } from "./to-radial";
import { toRadarOption } from "./to-radar-option";
import type { ChartTokens, RadarChartProps } from "./types";
import type { TooltipParam } from "./to-option";

/** Three checkout stages × two channels — one polygon per channel. */
const CHANNEL_ROWS: readonly Row[] = [
  { stage: "Visited", channel: "Direct", orders: 400 },
  { stage: "Cart", channel: "Direct", orders: 200 },
  { stage: "Checkout", channel: "Direct", orders: 80 },
  { stage: "Visited", channel: "Email", orders: 120 },
  { stage: "Cart", channel: "Email", orders: 60 },
  { stage: "Checkout", channel: "Email", orders: 20 },
];

const PROPS = {
  data: "funnel",
  category: "stage",
  value: "orders",
} as const;

const SPLIT_PROPS = { ...PROPS, series: "channel" } as const;

interface RadarIndicatorProbe {
  readonly name?: string;
  readonly max?: number;
}

interface RadarDatumProbe {
  readonly name?: string;
  readonly value?: readonly number[];
  readonly itemStyle?: { readonly color?: string };
  readonly lineStyle?: { readonly color?: string };
  readonly areaStyle?: { readonly opacity?: number };
}

interface RadarSeriesProbe {
  readonly type?: string;
  readonly symbolSize?: number;
  readonly label?: {
    readonly show?: boolean;
    readonly formatter?: (param: { readonly value?: unknown }) => string;
  };
  readonly data?: readonly RadarDatumProbe[];
}

interface RadarOptionProbe {
  readonly radar?: {
    readonly indicator?: readonly RadarIndicatorProbe[];
    readonly shape?: string;
    readonly center?: readonly unknown[];
    readonly radius?: string;
    readonly axisName?: {
      readonly fontSize?: number;
      readonly formatter?: (name?: string) => string;
    };
  };
  readonly series?: readonly RadarSeriesProbe[];
  readonly legend?: { readonly top?: number };
  readonly color?: unknown;
  readonly tooltip?: { readonly trigger?: string };
}

function option(
  props: RadarChartProps = SPLIT_PROPS,
  rows: readonly Row[] = CHANNEL_ROWS,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
): RadarOptionProbe {
  const model = toRadial(
    rows,
    props.series === undefined
      ? { category: props.category, value: props.value }
      : {
          category: props.category,
          value: props.value,
          series: props.series,
        },
  );
  return toRadarOption(model, props, tokens) as RadarOptionProbe;
}

describe("toRadarOption", () => {
  it("draws one indicator per category, in the model's order", () => {
    const radar = option().radar;
    expect(radar?.indicator?.map((i) => i.name)).toEqual([
      "Visited",
      "Cart",
      "Checkout",
    ]);
  });

  it("stringifies a numeric category — a number would read as an index", () => {
    const rows: readonly Row[] = [
      { stage: 1, orders: 4 },
      { stage: 2, orders: 6 },
      { stage: 3, orders: 8 },
    ];
    const radar = option(PROPS, rows).radar;
    expect(radar?.indicator?.map((i) => i.name)).toEqual(["1", "2", "3"]);
  });

  it("gives every indicator one shared max rounded up to a clean step", () => {
    const rows: readonly Row[] = [
      { stage: "Visited", orders: 1234 },
      { stage: "Cart", orders: 700 },
      { stage: "Checkout", orders: 210 },
    ];
    const radar = option(PROPS, rows).radar;
    expect(radar?.indicator?.map((i) => i.max)).toEqual([1300, 1300, 1300]);
  });

  it("lets the author's max override the rounded one", () => {
    const radar = option({ ...PROPS, max: 500 }).radar;
    expect(radar?.indicator?.map((i) => i.max)).toEqual([500, 500, 500]);
  });

  it("reads an all-zero model's max as 1 rather than a degenerate grid", () => {
    const rows: readonly Row[] = [
      { stage: "Visited", orders: 0 },
      { stage: "Cart", orders: 0 },
      { stage: "Checkout", orders: 0 },
    ];
    const radar = option(PROPS, rows).radar;
    expect(radar?.indicator?.map((i) => i.max)).toEqual([1, 1, 1]);
  });

  it("draws a polygon grid by default and the circle shape on request", () => {
    expect(option().radar?.shape).toBe("polygon");
    expect(option({ ...PROPS, shape: "circle" }).radar?.shape).toBe("circle");
  });

  it("keeps the grid clear of its axis names and the legend row", () => {
    const radar = option().radar;
    expect(radar?.center).toEqual(["50%", "52%"]);
    expect(radar?.radius).toBe("62%");
  });

  it("truncates an axis name past twenty characters", () => {
    const rows: readonly Row[] = [
      { stage: "a".repeat(25), orders: 4 },
      { stage: "Cart", orders: 6 },
      { stage: "Checkout", orders: 8 },
    ];
    const formatter = option(PROPS, rows).radar?.axisName?.formatter;
    expect(formatter?.("a".repeat(25))).toBe(`${"a".repeat(20)}...`);
    expect(formatter?.("Cart")).toBe("Cart");
  });

  it("shrinks the axis-name font past ten indicators", () => {
    const stages = Array.from({ length: 11 }, (_, i) => `Stage ${i + 1}`);
    const rows: readonly Row[] = stages.map((stage, i) => ({
      stage,
      orders: i + 1,
    }));
    expect(option(PROPS, rows).radar?.axisName?.fontSize).toBe(10);
    expect(option().radar?.axisName?.fontSize).toBe(12);
  });

  it("draws one polygon per series, index-aligned with the indicators", () => {
    const series = option().series?.[0];
    expect(series?.type).toBe("radar");
    expect(series?.data?.map((d) => d.name)).toEqual(["Direct", "Email"]);
    expect(series?.data?.[0]?.value).toEqual([400, 200, 80]);
    expect(series?.data?.[1]?.value).toEqual([120, 60, 20]);
  });

  it("fills each polygon by default and leaves it open with fill={false}", () => {
    expect(option().series?.[0]?.data?.[0]?.areaStyle?.opacity).toBeCloseTo(
      0.2,
    );
    const unfilled = option({ ...SPLIT_PROPS, fill: false });
    expect(unfilled.series?.[0]?.data?.[0]?.areaStyle).toBeUndefined();
  });

  it("withholds the vertex labels unless showValues asks for them", () => {
    expect(option().series?.[0]?.label?.show).toBeFalsy();
    const shown = option({
      ...SPLIT_PROPS,
      showValues: true,
      valueFmt: "num0",
    });
    const label = shown.series?.[0]?.label;
    expect(label?.show).toBe(true);
    expect(label?.formatter?.({ value: 1234.4 })).toBe("1,234");
  });

  it("paints every polygon the colour its series name owns", () => {
    const painted = option({
      ...SPLIT_PROPS,
      seriesColors: { Email: "#654321" },
    });
    const data = painted.series?.[0]?.data;
    const direct = data?.find((d) => d.name === "Direct");
    const email = data?.find((d) => d.name === "Email");
    expect(email?.itemStyle?.color).toBe("#654321");
    expect(email?.lineStyle?.color).toBe("#654321");
    expect(direct?.itemStyle?.color).toBe(
      LIGHT_CHART_TOKENS.series[0] as string,
    );
    expect(painted.color).toBeUndefined();
  });

  it("shows the legend exactly when the series column is bound", () => {
    expect(option(SPLIT_PROPS).legend?.top).toBe(0);
    expect(option(PROPS).legend).toBeUndefined();
    expect(option({ ...PROPS, legend: true }).legend?.top).toBe(0);
    expect(option({ ...SPLIT_PROPS, legend: false }).legend).toBeUndefined();
  });

  it("describes the radar and the column its polygons are split by", () => {
    expect(ariaDescription(option(SPLIT_PROPS))).toBe(
      "radar chart of orders by stage, split by channel",
    );
    expect(ariaDescription(option(PROPS))).toBe(
      "radar chart of orders by stage",
    );
  });

  it("lists every indicator's formatted measure in the item tooltip", () => {
    const formatter = tooltipFormatter(
      option({ ...SPLIT_PROPS, valueFmt: "num0" }),
    );
    const html = formatter({
      name: "Direct",
      value: [400, 200, 80],
    } as TooltipParam);
    expect(html).toBe("Direct<br/>Visited: 400<br/>Cart: 200<br/>Checkout: 80");
  });

  it("escapes series names and categories — both are data", () => {
    const rows: readonly Row[] = [
      { stage: "<b>Visited</b>", channel: "<i>Direct</i>", orders: 1 },
      { stage: "Cart", channel: "<i>Direct</i>", orders: 2 },
      { stage: "Checkout", channel: "<i>Direct</i>", orders: 3 },
    ];
    const formatter = tooltipFormatter(
      option({ ...SPLIT_PROPS, valueFmt: "num0" }, rows),
    );
    expect(
      formatter({ name: "<i>Direct</i>", value: [1, 2, 3] } as TooltipParam),
    ).toBe(
      "&lt;i&gt;Direct&lt;/i&gt;<br/>&lt;b&gt;Visited&lt;/b&gt;: 1<br/>Cart: 2<br/>Checkout: 3",
    );
  });

  it("throws FormatError naming a bad valueFmt before any row exists", () => {
    expect(() => option({ ...PROPS, valueFmt: "bogus" }, [])).toThrow(
      FormatError,
    );
    expect(() => option({ ...PROPS, valueFmt: "bogus" }, [])).toThrow(
      /fmt="bogus"/,
    );
  });
});
