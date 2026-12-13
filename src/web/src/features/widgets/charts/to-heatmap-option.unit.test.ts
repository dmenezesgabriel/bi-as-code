import { describe, expect, it } from "vitest";
import { FormatError } from "../value/types";
import {
  TREND_ROWS,
  ariaDescription,
  tooltipFormatter,
} from "./series-chart.fixture";
import { DARK_CHART_TOKENS, LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { toHeatmap } from "./to-heatmap";
import { cieLightness } from "./colour-math";
import { toHeatmapOption } from "./to-heatmap-option";
import type { ChartTokens } from "./types";

const PROPS = {
  data: "q",
  x: "week",
  y: "region",
  value: "orders",
} as const;

function option(
  props: Parameters<typeof toHeatmapOption>[1] = PROPS,
  rows = TREND_ROWS,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
) {
  return toHeatmapOption(
    toHeatmap(rows, { x: props.x, y: props.y, value: props.value }),
    props,
    tokens,
  );
}

describe("toHeatmapOption", () => {
  it("emits a heatmap series over two category axes, x on top, y inverted", () => {
    const model = toHeatmap(TREND_ROWS, PROPS);
    const opt = toHeatmapOption(model, PROPS, LIGHT_CHART_TOKENS);
    const xAxis = opt.xAxis as {
      type?: string;
      position?: string;
      data?: unknown[];
    };
    const yAxis = opt.yAxis as {
      type?: string;
      inverse?: boolean;
      data?: unknown[];
    };
    const series = opt.series as { type?: string; data?: unknown[] }[];
    expect(xAxis.type).toBe("category");
    expect(xAxis.position).toBe("top");
    // Category data is stringified — a numeric category must not reach
    // ECharts as a number (it would read as an ordinal index).
    expect(xAxis.data).toEqual(["1", "2", "3"]);
    expect(yAxis.type).toBe("category");
    expect(yAxis.inverse).toBe(true);
    expect(yAxis.data).toEqual(["North", "South"]);
    expect(series[0]?.type).toBe("heatmap");
    // The series mirrors the model's cells as copied tuples.
    expect(series[0]?.data).toEqual(model.cells.map((c) => [...c]));
  });

  it("drives a continuous visualMap strip from the observed min/max", () => {
    const visualMap = option().visualMap as {
      min?: number;
      max?: number;
      calculable?: boolean;
      orient?: string;
      show?: boolean;
      inRange?: { color?: unknown };
    };
    expect(visualMap.min).toBe(90);
    expect(visualMap.max).toBe(140);
    expect(visualMap.calculable).toBe(false);
    expect(visualMap.orient).toBe("horizontal");
    // The light ramp's low stop clears WCAG 1.4.11 against the card, so a
    // cell carrying data never reads as the empty page surface.
    expect(visualMap.inRange?.color).toEqual(["#009cee", "#004b76"]);
  });

  it("runs from a visible dim accent to a bright one on a dark surface", () => {
    const visualMap = option(PROPS, TREND_ROWS, DARK_CHART_TOKENS)
      .visualMap as {
      inRange?: { color?: unknown };
    };
    const [low, high] = visualMap.inRange?.color as [string, string];
    expect(low).toBe("#0072b2");
    expect(cieLightness(high)).toBeGreaterThanOrEqual(91);
  });

  it("expands a lone colorScale colour into a floor-clearing ramp per mode", () => {
    const light = option({ ...PROPS, colorScale: "#f59e0b" }).visualMap as {
      inRange?: { color?: unknown };
    };
    const dark = option(
      { ...PROPS, colorScale: ["#f59e0b"] },
      TREND_ROWS,
      DARK_CHART_TOKENS,
    ).visualMap as { inRange?: { color?: unknown } };
    expect(light.inRange?.color).toEqual(["#c4800a", "#563a04"]);
    const [, darkHigh] = dark.inRange?.color as [string, string];
    expect(cieLightness(darkHigh)).toBeGreaterThanOrEqual(91);
  });

  it("passes a multi-color colorScale through verbatim", () => {
    const visualMap = option({
      ...PROPS,
      colorScale: ["#fef3c7", "#d97706", "#7c2d12"],
    }).visualMap as { inRange?: { color?: unknown } };
    expect(visualMap.inRange?.color).toEqual(["#fef3c7", "#d97706", "#7c2d12"]);
  });

  it("ramps from the surface to a one-colour theme scale when colorScale is unset", () => {
    const tokens = { ...DARK_CHART_TOKENS, scale: ["#60a5fa"] };

    const visualMap = option(PROPS, TREND_ROWS, tokens).visualMap as {
      inRange?: { color?: unknown };
    };

    const [low, high] = visualMap.inRange?.color as [string, string];
    expect(low).toBe("#60a5fa");
    expect(cieLightness(high)).toBeGreaterThanOrEqual(91);
  });

  it("draws a multi-colour theme scale as written when colorScale is empty", () => {
    const tokens = {
      ...LIGHT_CHART_TOKENS,
      scale: ["#fef3c7", "#1e40af", "#172554"],
    };

    const visualMap = option({ ...PROPS, colorScale: [] }, TREND_ROWS, tokens)
      .visualMap as { inRange?: { color?: unknown } };

    expect(visualMap.inRange?.color).toEqual(["#fef3c7", "#1e40af", "#172554"]);
  });

  it("lets a widget's colorScale win over the theme scale", () => {
    const tokens = { ...LIGHT_CHART_TOKENS, scale: ["#1e40af"] };

    const visualMap = option(
      { ...PROPS, colorScale: "#f59e0b" },
      TREND_ROWS,
      tokens,
    ).visualMap as { inRange?: { color?: unknown } };

    expect(visualMap.inRange?.color).toEqual(["#c4800a", "#563a04"]);
  });

  it("prints a whole measure whole on the strip, with no format given", () => {
    const whole = [
      { week: 1, region: "North", orders: 4 },
      { week: 2, region: "North", orders: 22 },
    ];
    const visualMap = option(PROPS, whole).visualMap as { text?: unknown[] };
    expect(visualMap.text).toEqual(["22", "4"]);
  });

  it("labels the strip ends with valueFmt and hides it on legend=false", () => {
    const shown = option({ ...PROPS, valueFmt: "usd0" }).visualMap as {
      show?: boolean;
      text?: unknown[];
    };
    expect(shown.show).not.toBe(false);
    expect(shown.text).toEqual(["$140", "$90"]);
    const hidden = option({ ...PROPS, legend: false }).visualMap as {
      show?: boolean;
    };
    expect(hidden.show).toBe(false);
  });

  it("stays a single pinned color when min equals max", () => {
    const flat = [
      { week: 1, region: "North", orders: 7 },
      { week: 1, region: "South", orders: 7 },
    ];
    const visualMap = option(PROPS, flat).visualMap as {
      min?: number;
      max?: number;
      inRange?: { color?: unknown };
    };
    expect(visualMap.min).toBe(7);
    expect(visualMap.max).toBe(7);
    expect(visualMap.inRange?.color).toEqual(["#009cee", "#004b76"]);
  });

  it("formats a cell tooltip with the x/y/value rows", () => {
    const opt = option({ ...PROPS, valueFmt: "num0", xFmt: "num0" });
    expect((opt.tooltip as { trigger?: string }).trigger).toBe("item");
    const html = tooltipFormatter(opt)({ value: [2, 1, 100] });
    expect(html).toContain("week");
    expect(html).toContain("3");
    expect(html).toContain("region");
    expect(html).toContain("South");
    expect(html).toContain("orders: 100");
  });

  it("labels a Date category as its UTC calendar day, on the axis and in the tooltip", () => {
    const rows = [
      { week: new Date(Date.UTC(2026, 2, 2)), region: "North", orders: 5 },
    ];

    const opt = option(PROPS, rows);
    const html = tooltipFormatter(opt)({ value: [0, 0, 5] });

    expect((opt.xAxis as { data?: unknown[] }).data).toEqual(["2026-03-02"]);
    expect(html).toContain("2026-03-02");
  });

  it("escapes html in tooltip category labels", () => {
    const rows = [{ week: 1, region: "<b>x</b>", orders: 5 }];
    const html = tooltipFormatter(option(PROPS, rows))({
      value: [0, 0, 5],
    });
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;");
  });

  it("shows value labels only when labels is set", () => {
    const unlabeled = option().series as { label?: { show?: boolean } }[];
    expect(unlabeled[0]?.label?.show ?? false).toBe(false);
    const labeled = option({ ...PROPS, labels: true, valueFmt: "num0" })
      .series as { label?: { show?: boolean; formatter?: unknown } }[];
    expect(labeled[0]?.label?.show).toBe(true);
    const fmt = labeled[0]?.label?.formatter;
    expect(typeof fmt).toBe("function");
    expect(
      (fmt as (p: { value: unknown[] }) => string)({ value: [0, 0, 95.4] }),
    ).toBe("95");
  });

  it("describes the chart in the aria label", () => {
    expect(ariaDescription(option())).toBe(
      "heatmap chart of orders by week and region",
    );
    expect(ariaDescription(option({ ...PROPS, title: "Load" }))).toBe(
      "heatmap chart of orders by week and region",
    );
  });

  it("reserves grid room for the strip only when shown", () => {
    const shown = option().grid as { bottom?: number };
    const hidden = option({ ...PROPS, legend: false }).grid as {
      bottom?: number;
    };
    expect(shown.bottom).toBeGreaterThan(hidden.bottom ?? 0);
  });

  it.each(["xFmt", "yFmt", "valueFmt", "labelsFmt"] as const)(
    "throws FormatError for a bogus %s code",
    (prop) => {
      expect(() => option({ ...PROPS, [prop]: "bogus" })).toThrowError(
        FormatError,
      );
    },
  );
});

describe("toHeatmapOption one unit per scale", () => {
  const WIDE_ROWS = [
    { week: 1000, region: "North", orders: 1000 },
    { week: 9000, region: "North", orders: 9000 },
  ];

  it("formats the colour strip's ends and ticks against the value range", () => {
    const visualMap = option(PROPS, WIDE_ROWS).visualMap as {
      text?: string[];
      formatter?: (v: unknown) => string;
    };

    expect(visualMap.text).toEqual(["9k", "1k"]);
    expect(visualMap.formatter?.(3000)).toBe("3k");
  });

  it("formats cell labels against the value range", () => {
    const series = option({ ...PROPS, labels: true }, WIDE_ROWS).series as {
      label?: { formatter?: (p: { value: unknown[] }) => string };
    }[];

    const text = series[0]?.label?.formatter?.({ value: [0, 0, 3700] });

    expect(text).toBe("4k");
  });

  it("formats a numeric category axis against its domain when fmt is set", () => {
    const xAxis = option({ ...PROPS, xFmt: "num" }, WIDE_ROWS).xAxis as {
      data?: unknown[];
    };

    expect(xAxis.data).toEqual(["1k", "9k"]);
  });

  it("keeps the tooltip on the value's own magnitude", () => {
    const html = tooltipFormatter(option(PROPS, WIDE_ROWS))({
      value: [0, 0, 1000],
    });

    expect(html).toContain("orders: 1,000");
  });
});
