import { describe, expect, it } from "vitest";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { SECOND_AXIS_RESERVE_PX } from "./second-axis";
import { toCandlestickOption } from "./to-candlestick-option";
import { describeChart } from "./to-option";
import type {
  Candle,
  CandlestickChartProps,
  CandlestickModel,
  ChartTokens,
} from "./types";

const PROPS = {
  data: "share_price",
  x: "day",
  open: "open",
  high: "high",
  low: "low",
  close: "close",
} as const;
const WITH_VOLUME = { ...PROPS, volume: "shares" } as const;

const FIRST_CANDLE: Candle = {
  x: "2026-01-05",
  open: 10,
  high: 14,
  low: 9,
  close: 13,
  volume: 9_000,
};
// No volume: the candle still draws, but its volume bar has nothing to show.
const SECOND_CANDLE: Candle = {
  x: "2026-01-06",
  open: 13,
  high: 15,
  low: 11,
  close: 12,
};
const MODEL: CandlestickModel = { candles: [FIRST_CANDLE, SECOND_CANDLE] };

interface AxisProbe {
  readonly type?: string;
  readonly data?: readonly unknown[];
  readonly position?: string;
  readonly scale?: boolean;
  readonly max?: number;
  readonly splitLine?: { readonly show?: boolean };
  readonly axisLabel?: { readonly formatter?: (value: unknown) => string };
  readonly axisPointer?: {
    readonly label?: {
      readonly formatter?: (params: { value: unknown }) => string;
    };
  };
}

interface SeriesProbe {
  readonly type?: string;
  readonly yAxisIndex?: number;
  readonly barMaxWidth?: number;
  readonly data?: readonly unknown[];
  readonly itemStyle?: {
    readonly color?: string;
    readonly color0?: string;
    readonly borderColor?: string;
    readonly borderColor0?: string;
    readonly borderWidth?: number;
    readonly opacity?: number;
  };
}

interface CandlestickOptionProbe {
  readonly grid?: { readonly right?: number };
  readonly xAxis?: AxisProbe;
  readonly yAxis?: readonly AxisProbe[];
  readonly series?: readonly SeriesProbe[];
  readonly tooltip?: {
    readonly trigger?: string;
    readonly axisPointer?: { readonly type?: string };
    readonly formatter?: (params: unknown) => string;
  };
  readonly aria?: {
    readonly enabled?: boolean;
    readonly label?: { readonly description?: string };
  };
}

function probe(
  props: CandlestickChartProps = WITH_VOLUME,
  model: CandlestickModel = MODEL,
  tokens: ChartTokens = LIGHT_CHART_TOKENS,
): CandlestickOptionProbe {
  return toCandlestickOption(model, props, tokens) as CandlestickOptionProbe;
}

function seriesAt(option: CandlestickOptionProbe, index: number): SeriesProbe {
  const series = option.series?.[index];
  if (series === undefined) throw new Error(`series ${index} missing`);
  return series;
}

function axisAt(option: CandlestickOptionProbe, index: number): AxisProbe {
  const axis = option.yAxis?.[index];
  if (axis === undefined) throw new Error(`y axis ${index} missing`);
  return axis;
}

function tickFormatter(axis: AxisProbe): (value: unknown) => string {
  const formatter = axis.axisLabel?.formatter;
  if (formatter === undefined) throw new Error("axis formatter missing");
  return formatter;
}

describe("toCandlestickOption", () => {
  it("draws one candle per model candle in echarts' tuple order", () => {
    const candles = seriesAt(probe(), 0);

    expect(candles.type).toBe("candlestick");
    // [x, open, close, low, high] — the one place the named record is
    // converted; the tooltip reads the record instead.
    expect(candles.data).toEqual([
      ["2026-01-05", 10, 13, 9, 14],
      ["2026-01-06", 13, 12, 11, 15],
    ]);
  });

  it("binds the candles to the price axis and the volume to the second", () => {
    const option = probe();

    expect(seriesAt(option, 0).yAxisIndex).toBe(0);
    expect(seriesAt(option, 1).yAxisIndex).toBe(1);
    expect(option.yAxis).toHaveLength(2);
  });

  it("draws the volume as bars sized like the candles", () => {
    const volume = seriesAt(probe(), 1);

    expect(volume.type).toBe("bar");
    expect(volume.barMaxWidth).toBe(50);
    expect(volume.itemStyle?.opacity).toBe(0.5);
  });

  it("leaves a volume bar out of the row whose candle has none", () => {
    const volume = seriesAt(probe(), 1);

    expect(volume.data).toEqual([
      ["2026-01-05", 9_000],
      ["2026-01-06", null],
    ]);
  });

  it("draws no volume series or second axis when no volume column is bound", () => {
    const option = probe(PROPS);

    expect(option.series).toHaveLength(1);
    expect(option.yAxis).toHaveLength(1);
  });

  it("caps the volume axis at three times the tallest bar", () => {
    const volumeAxis = axisAt(probe(), 1);

    expect(volumeAxis).toMatchObject({
      position: "right",
      splitLine: { show: false },
      max: 27_000,
    });
  });

  it("leaves the volume axis to the engine when no candle carries a volume", () => {
    const volumeAxis = axisAt(
      probe(WITH_VOLUME, { candles: [SECOND_CANDLE] }),
      1,
    );

    expect(volumeAxis.max).toBeUndefined();
  });

  it("formats the volume axis' ticks with volumeFmt, whole numbers by default", () => {
    const formatted = tickFormatter(axisAt(probe(), 1));
    const custom = tickFormatter(
      axisAt(probe({ ...WITH_VOLUME, volumeFmt: "num0k" }), 1),
    );

    expect(formatted(27_000)).toBe("27,000");
    expect(custom(27_000)).toBe("27k");
  });

  it("reserves the second axis' gutter only when volume is drawn", () => {
    expect(probe().grid?.right).toBe(SECOND_AXIS_RESERVE_PX);
    expect(probe(PROPS).grid?.right).toBe(16);
  });

  it("scales the price axis to the candles and formats its ticks", () => {
    const priceAxis = axisAt(probe(), 0);
    const formatted = tickFormatter(
      axisAt(probe({ ...WITH_VOLUME, yFmt: "usd0" }), 0),
    );

    expect(priceAxis.scale).toBe(true);
    expect(formatted(13)).toBe("$13");
  });

  it("draws a category x axis over the candle dates", () => {
    const xAxis = probe().xAxis;

    expect(xAxis?.type).toBe("category");
    expect(xAxis?.data).toEqual(["2026-01-05", "2026-01-06"]);
  });

  it("draws a time x axis when the dates arrive as Date cells", () => {
    const model = {
      candles: [{ ...FIRST_CANDLE, x: new Date("2026-01-05T00:00:00Z") }],
    };

    expect(probe(WITH_VOLUME, model).xAxis?.type).toBe("time");
  });

  it("lists the date and every leg in the axis tooltip", () => {
    const formatter = probe().tooltip?.formatter;

    expect(formatter?.([{ dataIndex: 0 }])).toBe(
      "2026-01-05<br/>Open: 10<br/>High: 14<br/>Low: 9<br/>Close: 13<br/>Volume: 9,000",
    );
  });

  it("omits the volume row for a candle with no volume", () => {
    const formatter = probe().tooltip?.formatter;

    expect(formatter?.([{ dataIndex: 1 }])).toBe(
      "2026-01-06<br/>Open: 13<br/>High: 15<br/>Low: 11<br/>Close: 12",
    );
  });

  it("keeps each price leg's own precision when no yFmt is set", () => {
    const model = {
      candles: [
        {
          x: "2026-01-05",
          open: 96.2,
          high: 104.1,
          low: 95.1,
          close: 98.8,
        },
      ],
    };
    const formatter = probe(WITH_VOLUME, model).tooltip?.formatter;

    // The axis' whole-number ticks must not round the tooltip's cents: a
    // price chart that reports 96 for 96.2 is wrong.
    expect(formatter?.([{ dataIndex: 0 }])).toBe(
      "2026-01-05<br/>Open: 96.2<br/>High: 104.1<br/>Low: 95.1<br/>Close: 98.8",
    );
  });

  it("labels the x pointer with the candle's date instead of a midnight timestamp", () => {
    const model = {
      candles: [{ ...FIRST_CANDLE, x: new Date("2026-01-05T00:00:00Z") }],
    };
    const formatter = probe(WITH_VOLUME, model).xAxis?.axisPointer?.label
      ?.formatter;

    expect(formatter?.({ value: Date.UTC(2026, 0, 5) })).toBe("2026-01-05");
  });

  it("formats the x pointer label with xFmt when one is bound", () => {
    const model = {
      candles: [{ ...FIRST_CANDLE, x: new Date("2026-01-05T00:00:00Z") }],
    };
    const formatter = probe({ ...WITH_VOLUME, xFmt: "shortdate" }, model).xAxis
      ?.axisPointer?.label?.formatter;

    expect(formatter?.({ value: Date.UTC(2026, 0, 5) })).toBe("Jan 5/26");
  });

  it("escapes markup in the tooltip's date", () => {
    const model = { candles: [{ ...FIRST_CANDLE, x: "<b>day</b>" }] };
    const formatter = probe(WITH_VOLUME, model).tooltip?.formatter;

    expect(formatter?.([{ dataIndex: 0 }])).toContain("&lt;b&gt;day&lt;/b&gt;");
  });

  it("titles a time-axis tooltip by the xFmt code", () => {
    const model = {
      candles: [{ ...FIRST_CANDLE, x: new Date("2026-01-05T00:00:00Z") }],
    };
    const formatter = probe({ ...WITH_VOLUME, xFmt: "longdate" }, model).tooltip
      ?.formatter;

    expect(formatter?.([{ dataIndex: 0 }])).toContain("January 5, 2026");
  });

  it("uses an axis tooltip with a cross pointer", () => {
    const tooltip = probe().tooltip;

    expect(tooltip).toMatchObject({
      trigger: "axis",
      axisPointer: { type: "cross" },
    });
  });

  it("paints up candles from the positive token and down from the negative", () => {
    const itemStyle = seriesAt(probe(), 0).itemStyle;

    expect(itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.positive,
      color0: LIGHT_CHART_TOKENS.negative,
      borderColor: LIGHT_CHART_TOKENS.positive,
      borderColor0: LIGHT_CHART_TOKENS.negative,
      borderWidth: 2,
    });
  });

  it("lets upColor and downColor override the tokens", () => {
    const itemStyle = seriesAt(
      probe({ ...WITH_VOLUME, upColor: "#0a0", downColor: "#a00" }),
      0,
    ).itemStyle;

    expect(itemStyle).toMatchObject({
      color: "#0a0",
      color0: "#a00",
      borderColor: "#0a0",
      borderColor0: "#a00",
    });
  });

  it("throws FormatError for a bogus yFmt or volumeFmt before any row exists", () => {
    const empty: CandlestickModel = { candles: [] };

    expect(() => probe({ ...WITH_VOLUME, yFmt: "bogus" }, empty)).toThrowError(
      FormatError,
    );
    expect(() =>
      probe({ ...WITH_VOLUME, volumeFmt: "bogus" }, empty),
    ).toThrowError(FormatError);
  });

  it("throws FormatError for a bogus xFmt against a real x cell", () => {
    expect(() => probe({ ...WITH_VOLUME, xFmt: "bogus" })).toThrowError(
      FormatError,
    );
  });

  it("describes the chart for aria", () => {
    expect(probe().aria).toEqual({
      enabled: true,
      label: { description: describeChart("candlestick", WITH_VOLUME) },
    });
  });
});
