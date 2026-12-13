import { describe, expect, it } from "vitest";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import {
  referenceOverlay,
  referenceTimeExtent,
  referenceValueExtent,
  referenceXExtent,
} from "./references-option";
import type { ChartReferenceLineSpec, ChartTokens, XAxisKind } from "./types";

interface LineMarkProbe {
  readonly type?: string;
  readonly silent?: boolean;
  readonly data?: readonly unknown[];
  readonly yAxisIndex?: number;
  readonly markLine?: {
    readonly silent?: boolean;
    readonly animation?: boolean;
    readonly symbol?: string;
    readonly data?: readonly unknown[];
    readonly lineStyle?: {
      readonly color?: string;
      readonly width?: number;
      readonly type?: string;
    };
    readonly label?: {
      readonly show?: boolean;
      readonly formatter?: () => string;
      readonly color?: string;
      readonly backgroundColor?: string;
      readonly position?: string;
      readonly rotate?: number;
    };
    readonly emphasis?: { readonly disabled?: boolean };
  };
}

function overlay(
  specs: readonly ChartReferenceLineSpec[],
  context: Partial<{
    xType: XAxisKind;
    yFmt: string;
    xFmt: string;
    yRange: { min: number; max: number };
    xRange: { min: number; max: number };
    tokens: ChartTokens;
  }> = {},
) {
  return referenceOverlay(specs, {
    tokens: LIGHT_CHART_TOKENS,
    xType: "value",
    ...context,
  });
}

function lineAt(specs: readonly ChartReferenceLineSpec[]): LineMarkProbe {
  return overlay(specs).series[0] as LineMarkProbe;
}

function labelText(mark: LineMarkProbe): string | undefined {
  return mark.markLine?.label?.formatter?.();
}

describe("referenceOverlay lines", () => {
  it("draws a y line as one silent overlay series with no data", () => {
    const mark = lineAt([{ kind: "line", y: 1200, label: "Plan" }]);

    expect(mark).toMatchObject({
      type: "line",
      silent: true,
      data: [],
      markLine: {
        silent: true,
        animation: false,
        symbol: "none",
        emphasis: { disabled: true },
      },
    });
    expect(mark.markLine?.data).toEqual([{ yAxis: 1200 }]);
  });

  it("defaults to a dashed muted line and a card-backed label", () => {
    const mark = lineAt([{ kind: "line", y: 5 }]);

    expect(mark.markLine?.lineStyle).toEqual({
      color: LIGHT_CHART_TOKENS.mutedForeground,
      width: 1.5,
      type: "dashed",
    });
    expect(mark.markLine?.label?.backgroundColor).toBe(LIGHT_CHART_TOKENS.card);
    expect(mark.markLine?.label?.color).toBe(
      LIGHT_CHART_TOKENS.mutedForeground,
    );
    // Under the end, level: a target at the axis top would clip a label
    // above it and a vertical line's would read sideways.
    expect(mark.markLine?.label?.position).toBe("insideEndBottom");
    expect(mark.markLine?.label?.rotate).toBe(0);
  });

  it("keeps an explicit colour and style", () => {
    const mark = lineAt([
      { kind: "line", y: 5, color: "#f00", style: "dotted" },
    ]);

    expect(mark.markLine?.lineStyle).toMatchObject({
      color: "#f00",
      type: "dotted",
    });
    expect(mark.markLine?.label?.color).toBe("#f00");
  });

  it("draws an x line vertically at its category or date", () => {
    const mark = lineAt([{ kind: "line", x: "2026-08-17" }]);

    expect(mark.markLine?.data).toEqual([{ xAxis: "2026-08-17" }]);
  });

  it("draws a sloped line between its two coordinates", () => {
    const mark = lineAt([
      { kind: "line", x1: 1, y1: 2, x2: 3, y2: 4, label: "Ramp" },
    ]);

    expect(mark.markLine?.data).toEqual([
      [{ coord: [1, 2] }, { coord: [3, 4] }],
    ]);
    expect(mark.markLine?.label?.show).toBe(true);
    expect(labelText(mark)).toBe("Ramp");
  });

  it("prints the label and the formatted value together", () => {
    const mark = lineAt([
      { kind: "line", y: 1200, label: "Plan", fmt: "num0" },
    ]);

    expect(labelText(mark)).toBe("Plan (1,200)");
  });

  it("prints the value alone with no label", () => {
    const mark = lineAt([{ kind: "line", y: 1200, fmt: "num0" }]);

    expect(labelText(mark)).toBe("1,200");
  });

  it("prints the label alone under hideValue", () => {
    const mark = lineAt([
      { kind: "line", y: 1200, label: "Plan", fmt: "num0", hideValue: true },
    ]);

    expect(labelText(mark)).toBe("Plan");
  });

  it("formats through the axis fmt and range when no fmt is set", () => {
    const overlayOf = overlay([{ kind: "line", y: 1200, label: "Plan" }], {
      yFmt: "usd",
      yRange: { min: 0, max: 20_000 },
    });

    expect(
      (overlayOf.series[0] as LineMarkProbe).markLine?.label?.formatter?.(),
    ).toBe("Plan ($1k)");
  });

  it("prints a category x line's label and value", () => {
    const mark = overlay([{ kind: "line", x: "2026-W33", label: "Launch" }], {
      xType: "category",
    }).series[0] as LineMarkProbe;

    expect(labelText(mark)).toBe("Launch (2026-W33)");
  });

  it("formats a numeric x line through xFmt and the x range", () => {
    const mark = overlay([{ kind: "line", x: 1200, label: "Now" }], {
      xFmt: "usd",
      xRange: { min: 0, max: 20_000 },
    }).series[0] as LineMarkProbe;

    expect(labelText(mark)).toBe("Now ($1k)");
  });

  it("hides the label when there is no text at all", () => {
    const mark = lineAt([{ kind: "line", y: 5, hideValue: true }]);

    expect(mark.markLine?.label?.show).toBe(false);
    expect(labelText(mark)).toBe("");
  });

  it('reads the second axis for axis="y2"', () => {
    expect(lineAt([{ kind: "line", y: 5 }]).yAxisIndex).toBeUndefined();
    expect(lineAt([{ kind: "line", y: 5, axis: "y2" }]).yAxisIndex).toBe(1);
  });

  it("keeps one overlay per spec in author order", () => {
    const built = overlay([
      { kind: "line", y: 1 },
      { kind: "line", y: 2 },
    ]);

    expect(built.series).toHaveLength(2);
    expect(
      built.series.map((s) => (s as LineMarkProbe).markLine?.data),
    ).toEqual([[{ yAxis: 1 }], [{ yAxis: 2 }]]);
  });

  it("returns no series and no description for no references", () => {
    const built = referenceOverlay([], {
      tokens: LIGHT_CHART_TOKENS,
      xType: "value",
    });

    expect(built.series).toEqual([]);
    expect(built.description).toBe("");
  });

  it("throws a FormatError for a code the value cannot take", () => {
    expect(() => lineAt([{ kind: "line", y: 5, fmt: "nope" }])).toThrow(
      FormatError,
    );
  });

  it("names a labelled line in the aria description", () => {
    const built = overlay([
      { kind: "line", y: 1200, label: "Plan", fmt: "num0" },
      { kind: "line", y: 900, fmt: "num0" },
    ]);

    expect(built.description).toBe(", with Plan at 1,200, with a line at 900");
  });
});

interface AreaMarkProbe {
  readonly silent?: boolean;
  readonly data?: readonly unknown[];
  readonly markArea?: {
    readonly silent?: boolean;
    readonly data?: readonly unknown[];
    readonly itemStyle?: {
      readonly color?: string;
      readonly opacity?: number;
    };
    readonly label?: {
      readonly show?: boolean;
      readonly formatter?: () => string;
      readonly position?: string;
    };
  };
}

interface PointMarkProbe {
  readonly silent?: boolean;
  readonly data?: readonly unknown[];
  readonly markPoint?: {
    readonly silent?: boolean;
    readonly symbol?: string;
    readonly symbolSize?: number;
    readonly data?: readonly { readonly coord?: readonly unknown[] }[];
    readonly label?: {
      readonly show?: boolean;
      readonly formatter?: () => string;
    };
    readonly itemStyle?: { readonly color?: string };
  };
}

function at<T>(
  index: number,
  specs: Parameters<typeof referenceOverlay>[0],
): T {
  return referenceOverlay(specs, {
    tokens: LIGHT_CHART_TOKENS,
    xType: "value",
  }).series[index] as T;
}

describe("referenceOverlay areas", () => {
  it("draws a y band across the plot", () => {
    const mark = at<AreaMarkProbe>(0, [
      { kind: "area", yMin: 900, yMax: 1100, label: "Band" },
    ]);

    expect(mark.silent).toBe(true);
    expect(mark.data).toEqual([]);
    expect(mark.markArea?.data).toEqual([[{ yAxis: 900 }, { yAxis: 1100 }]]);
    expect(mark.markArea?.label?.formatter?.()).toBe("Band");
    expect(mark.markArea?.label?.position).toBe("insideTop");
  });

  it("keeps every bound it is given and omits the rest", () => {
    const mark = at<AreaMarkProbe>(0, [
      { kind: "area", xMin: "2026-07-01", xMax: "2026-08-01" },
    ]);

    expect(mark.markArea?.data).toEqual([
      [{ xAxis: "2026-07-01" }, { xAxis: "2026-08-01" }],
    ]);
    expect(mark.markArea?.label?.show).toBe(false);
  });

  it("tints at 10% of the muted ink unless a colour is given", () => {
    const plain = at<AreaMarkProbe>(0, [{ kind: "area", yMin: 0 }]);
    const tinted = at<AreaMarkProbe>(0, [
      { kind: "area", yMin: 0, color: "#0a0" },
    ]);

    expect(plain.markArea?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.mutedForeground,
      opacity: 0.1,
    });
    expect(tinted.markArea?.itemStyle?.color).toBe("#0a0");
  });

  it("reports both y bounds for the axis and both x bounds for a time axis", () => {
    const built = referenceOverlay(
      [{ kind: "area", xMin: 1, xMax: 2, yMin: 3, yMax: 4 }],
      { tokens: LIGHT_CHART_TOKENS, xType: "value" },
    );

    expect(built.yValues).toEqual([3, 4]);
    expect(built.xValues).toEqual([1, 2]);
    // An unlabelled band has no value to speak; only a label names it.
    expect(built.description).toBe("");
  });

  it("names a labelled band in the aria description", () => {
    const built = referenceOverlay(
      [{ kind: "area", yMin: 0, label: "Normal band" }],
      { tokens: LIGHT_CHART_TOKENS, xType: "value" },
    );

    expect(built.description).toBe(", with Normal band");
  });
});

describe("referenceOverlay points", () => {
  it("draws one point at its data-space coordinate", () => {
    const mark = at<PointMarkProbe>(0, [
      { kind: "point", x: "2026-08-17", y: 1350, label: "Launch" },
    ]);

    expect(mark.silent).toBe(true);
    expect(mark.data).toEqual([]);
    expect(mark.markPoint?.data).toEqual([{ coord: ["2026-08-17", 1350] }]);
    expect(mark.markPoint?.symbol).toBe("circle");
    expect(mark.markPoint?.symbolSize).toBe(9);
    expect(mark.markPoint?.label?.formatter?.()).toBe("Launch");
    expect(mark.markPoint?.label?.show).toBe(true);
  });

  it("hides the label of an unlabelled point", () => {
    const mark = at<PointMarkProbe>(0, [{ kind: "point", x: 1, y: 2 }]);

    expect(mark.markPoint?.label?.show).toBe(false);
    expect(mark.markPoint?.label?.formatter?.()).toBe("");
  });

  it("takes an explicit colour", () => {
    const mark = at<PointMarkProbe>(0, [
      { kind: "point", x: 1, y: 2, color: "#f00" },
    ]);

    expect(mark.markPoint?.itemStyle?.color).toBe("#f00");
  });

  it("reports the point's y for the axis and names it in the description", () => {
    const built = referenceOverlay(
      [{ kind: "point", x: "2026-08-17", y: 1350, label: "Launch" }],
      {
        tokens: LIGHT_CHART_TOKENS,
        xType: "time",
        yFmt: "num0",
        yRange: { min: 0, max: 2000 },
      },
    );

    expect(built.yValues).toEqual([1350]);
    expect(built.xValues).toEqual(["2026-08-17"]);
    expect(built.description).toBe(", with Launch at 1,350");
  });
});

describe("referenceOverlay mixed marks", () => {
  it("keeps line, area and point in author order", () => {
    const built = referenceOverlay(
      [
        { kind: "point", x: 1, y: 2 },
        { kind: "area", yMin: 0 },
        { kind: "line", y: 5 },
      ],
      { tokens: LIGHT_CHART_TOKENS, xType: "value" },
    );

    expect(built.series).toHaveLength(3);
    expect(built.series[0]).toHaveProperty("markPoint");
    expect(built.series[1]).toHaveProperty("markArea");
    expect(built.series[2]).toHaveProperty("markLine");
  });
});

describe("reference axis extents", () => {
  it("changes nothing when every mark sits inside the data's extent", () => {
    expect(referenceValueExtent([1200], { min: 0, max: 1430 })).toEqual({});
    expect(referenceValueExtent([900, 1100], { min: 900, max: 1100 })).toEqual(
      {},
    );
  });

  it("raises a too-high mark to a round ceiling the axis can tick", () => {
    const extent = referenceValueExtent([1200], { min: 0, max: 1000 });

    expect(extent).toEqual({ max: 1500 });
  });

  it("lowers a too-low mark to a round floor, keeping zero the floor", () => {
    expect(referenceValueExtent([-150], { min: 0, max: 100 })).toEqual({
      min: -150,
    });
    expect(referenceValueExtent([-950], { min: 0, max: 100 })).toEqual({
      min: -1000,
    });
  });

  it("widens both ends when marks sit below and above the data", () => {
    const extent = referenceValueExtent([-50, 300], { min: 0, max: 100 });

    // span 350/5 = 70 -> step 100, so floor(-50) = -100 and ceil(300) = 300.
    expect(extent).toEqual({ min: -100, max: 300 });
  });

  it("adds no extent when there is nothing to include or no data span", () => {
    expect(referenceValueExtent([], { min: 0, max: 100 })).toEqual({});
    expect(referenceValueExtent([1200], undefined)).toEqual({});
  });

  it("returns a Date's epoch on a time axis only when it falls outside", () => {
    const domain = [
      new Date(Date.UTC(2026, 0, 1)),
      new Date(Date.UTC(2026, 2, 1)),
    ];

    expect(
      referenceTimeExtent([new Date(Date.UTC(2026, 1, 1))], domain),
    ).toEqual({});
    expect(
      referenceTimeExtent([new Date(Date.UTC(2026, 3, 1))], domain),
    ).toEqual({ max: Date.UTC(2026, 3, 1) });
  });

  it("leaves a category axis alone — it cannot place an absent category", () => {
    expect(referenceXExtent(["beyond"], "category", ["a", "b"])).toEqual({});
    expect(referenceXExtent([1200], "value", [0, 1000])).toEqual({
      max: 1500,
    });
  });
});
