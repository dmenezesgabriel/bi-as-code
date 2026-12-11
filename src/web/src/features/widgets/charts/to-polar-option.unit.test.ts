import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import {
  expectBadValueFormatRejected,
  expectLegendFollowsSeries,
  RADIAL_CHANNEL_ROWS as CHANNEL_ROWS,
  RADIAL_PROPS as PROPS,
  RADIAL_SPLIT_PROPS as SPLIT_PROPS,
  radialOption,
  radialRowsWithCategories as rowsWithCategories,
} from "./radial-option.fixture";
import { ariaDescription, tooltipFormatter } from "./series-chart.fixture";
import { toPolarOption } from "./to-polar-option";
import { toRadial } from "./to-radial";
import type { TooltipParam } from "./to-option";
import type { ChartTokens, PolarChartProps } from "./types";

interface PolarSeriesProbe {
  readonly type?: string;
  readonly name?: string;
  readonly coordinateSystem?: string;
  readonly stack?: string;
  readonly barCategoryGap?: string;
  readonly itemStyle?: { readonly color?: string };
  readonly data?: readonly number[];
}

interface PolarAngleAxisProbe {
  readonly type?: string;
  readonly data?: readonly unknown[];
  readonly axisLine?: { readonly show?: boolean };
  readonly axisTick?: { readonly show?: boolean };
  readonly axisLabel?: {
    readonly rotate?: number;
    readonly fontSize?: number;
    readonly formatter?: (value?: string) => string;
  };
}

interface PolarOptionProbe {
  readonly polar?: { readonly radius?: readonly string[] };
  readonly radiusAxis?: {
    readonly axisTick?: { readonly show?: boolean };
    readonly axisLabel?: { readonly show?: boolean };
  };
  readonly angleAxis?: PolarAngleAxisProbe;
  readonly series?: readonly PolarSeriesProbe[];
  readonly legend?: { readonly top?: number };
  readonly color?: unknown;
  readonly tooltip?: { readonly trigger?: string };
}

function option(
  props: PolarChartProps = SPLIT_PROPS,
  rows: readonly Row[] = CHANNEL_ROWS,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
): PolarOptionProbe {
  return radialOption<PolarChartProps, PolarOptionProbe>(
    toPolarOption,
    props,
    rows,
    tokens,
  );
}

describe("toPolarOption", () => {
  it("draws one angle category per category, in the model's order", () => {
    const axis = option().angleAxis;
    expect(axis?.type).toBe("category");
    expect(axis?.data).toEqual(["Visited", "Cart", "Checkout"]);
  });

  it("stringifies a numeric category — a number would read as an index", () => {
    const rows: readonly Row[] = [
      { stage: 1, orders: 4 },
      { stage: 2, orders: 6 },
      { stage: 3, orders: 8 },
    ];
    expect(option(PROPS, rows).angleAxis?.data).toEqual(["1", "2", "3"]);
  });

  it("keeps an inner ring clear of the drawn bars and their labels", () => {
    expect(option().polar?.radius).toEqual(["5%", "80%"]);
  });

  it("hides the radius axis, whose ticks would repeat the bar lengths", () => {
    const drawn = option();
    expect(drawn.radiusAxis?.axisTick?.show).toBe(false);
    expect(drawn.radiusAxis?.axisLabel?.show).toBe(false);
  });

  it("keeps the angle ring free of its own line and tick marks", () => {
    const axis = option().angleAxis;
    expect(axis?.axisLine?.show).toBe(false);
    expect(axis?.axisTick?.show).toBe(false);
  });

  it("keeps angle labels flat up to eight categories and turns them at nine", () => {
    expect(
      option(PROPS, rowsWithCategories(8)).angleAxis?.axisLabel?.rotate,
    ).toBe(0);
    expect(
      option(PROPS, rowsWithCategories(9)).angleAxis?.axisLabel?.rotate,
    ).toBe(45);
  });

  it("shrinks the angle-label font past ten categories", () => {
    expect(option().angleAxis?.axisLabel?.fontSize).toBe(12);
    expect(
      option(PROPS, rowsWithCategories(11)).angleAxis?.axisLabel?.fontSize,
    ).toBe(10);
  });

  it("truncates an angle label past twenty characters", () => {
    const rows: readonly Row[] = [
      { stage: "a".repeat(25), orders: 4 },
      { stage: "Cart", orders: 6 },
      { stage: "Checkout", orders: 8 },
    ];
    const formatter = option(PROPS, rows).angleAxis?.axisLabel?.formatter;
    expect(formatter?.("a".repeat(25))).toBe(`${"a".repeat(20)}...`);
    expect(formatter?.("Cart")).toBe("Cart");
  });

  it("draws one polar bar series per series, index-aligned with the angles", () => {
    const series = option().series ?? [];
    expect(series.map((s) => s.type)).toEqual(["bar", "bar"]);
    expect(series.map((s) => s.name)).toEqual(["Direct", "Email"]);
    expect(series.map((s) => s.coordinateSystem)).toEqual(["polar", "polar"]);
    expect(series[0]?.data).toEqual([400, 200, 80]);
    expect(series[1]?.data).toEqual([120, 60, 20]);
  });

  it("fills each angle slot so a stack reads as one ring", () => {
    expect(option().series?.[0]?.barCategoryGap).toBe("0%");
  });

  it("stacks the bars by default exactly when a series column is bound", () => {
    const stacks = option().series?.map((s) => s.stack);
    expect(stacks).toEqual(["total", "total"]);
    expect(
      option({ ...SPLIT_PROPS, stack: false }).series?.[0]?.stack,
    ).toBeUndefined();
    expect(option(PROPS).series?.[0]?.stack).toBeUndefined();
  });

  it("paints every bar the colour its series name owns", () => {
    const painted = option({
      ...SPLIT_PROPS,
      seriesColors: { Email: "#654321" },
    });
    const direct = painted.series?.find((s) => s.name === "Direct");
    const email = painted.series?.find((s) => s.name === "Email");
    expect(email?.itemStyle?.color).toBe("#654321");
    expect(direct?.itemStyle?.color).toBe(
      LIGHT_CHART_TOKENS.series[0] as string,
    );
    expect(painted.color).toBeUndefined();
  });

  it("keys its palette off the domain when a filter drops a name", () => {
    const spec = { category: "stage", value: "orders", series: "channel" };
    const narrowedRows = CHANNEL_ROWS.filter((row) => row.channel === "Email");
    const narrowed = toPolarOption(
      toRadial(narrowedRows, spec),
      SPLIT_PROPS,
      LIGHT_CHART_TOKENS,
      toRadial(CHANNEL_ROWS, spec),
    ) as PolarOptionProbe;
    const whole = option();

    // Without the domain model a lone Email bar series would take the first
    // palette slot; with it, Email keeps the colour the full chart gave it.
    expect(narrowed.series?.[0]?.itemStyle?.color).toBe(
      whole.series?.[1]?.itemStyle?.color,
    );
    expect(narrowed.series?.[0]?.itemStyle?.color).not.toBe(
      LIGHT_CHART_TOKENS.series[0],
    );
  });

  it("shows the legend exactly when the series column is bound", () => {
    expectLegendFollowsSeries((props) => option(props));
  });

  it("describes the polar chart and the column its bars are split by", () => {
    expect(ariaDescription(option(SPLIT_PROPS))).toBe(
      "polar chart of orders by stage, split by channel",
    );
    expect(ariaDescription(option(PROPS))).toBe(
      "polar chart of orders by stage",
    );
  });

  it("reads the hovered bar as its series, angle and formatted measure", () => {
    const formatter = tooltipFormatter(
      option({ ...SPLIT_PROPS, valueFmt: "num0" }),
    );
    const html = formatter({
      seriesName: "Direct",
      name: "Visited",
      value: 1234.4,
      dataIndex: 0,
    } as TooltipParam);
    expect(html).toBe("Direct<br/>Visited: 1,234");
  });

  it("takes the angle name from the model at the datum's index", () => {
    const formatter = tooltipFormatter(
      option({ ...SPLIT_PROPS, valueFmt: "num0" }),
    );
    const html = formatter({
      seriesName: "Email",
      name: "ignored",
      value: 60,
      dataIndex: 1,
    } as TooltipParam);
    expect(html).toBe("Email<br/>Cart: 60");
  });

  it("escapes series names and angle names — both are data", () => {
    const rows: readonly Row[] = [
      { stage: "<b>Visited</b>", channel: "<i>Direct</i>", orders: 1 },
      { stage: "Cart", channel: "<i>Direct</i>", orders: 2 },
      { stage: "Checkout", channel: "<i>Direct</i>", orders: 3 },
    ];
    const formatter = tooltipFormatter(
      option(
        {
          data: "funnel",
          category: "stage",
          value: "orders",
          series: "channel",
          valueFmt: "num0",
        },
        rows,
      ),
    );
    expect(
      formatter({
        seriesName: "<i>Direct</i>",
        value: 1,
        dataIndex: 0,
      } as TooltipParam),
    ).toBe("&lt;i&gt;Direct&lt;/i&gt;<br/>&lt;b&gt;Visited&lt;/b&gt;: 1");
  });

  it("builds an empty ring from no rows without inventing a category", () => {
    const empty = option({ ...PROPS, valueFmt: "num0" }, []);
    expect(empty.angleAxis?.data).toEqual([]);
    expect(empty.series).toEqual([]);
    expect(empty.tooltip?.trigger).toBe("item");
  });

  it("throws FormatError naming a bad valueFmt before any row exists", () => {
    expectBadValueFormatRejected((props, rows) => option(props, rows));
  });
});
