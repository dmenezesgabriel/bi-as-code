import { describe, expect, it } from "vitest";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { referenceOverlay } from "./references-option";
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
