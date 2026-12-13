import { describe, expect, it } from "vitest";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { ariaDescription, tooltipFormatter } from "./series-chart.fixture";
import type { CalendarModel, CalendarHeatmapProps } from "./types";
import { toCalendarOption } from "./to-calendar-option";

const PROPS = {
  data: "q",
  date: "order_date",
  value: "orders",
} as const satisfies CalendarHeatmapProps;

const MODEL: CalendarModel = {
  years: [2026],
  days: [
    { day: "2026-07-06", value: 2 },
    { day: "2026-07-07", value: 5 },
  ],
  min: 2,
  max: 5,
};

const TWO_YEARS: CalendarModel = {
  years: [2025, 2026],
  days: [
    { day: "2025-12-31", value: 1 },
    { day: "2026-01-01", value: 4 },
  ],
  min: 1,
  max: 4,
};

type CalendarConfig = {
  range?: string;
  top?: number;
  cellSize?: [string, number];
  itemStyle?: { color?: string; borderWidth?: number; borderColor?: string };
  splitLine?: { show?: boolean; lineStyle?: { color?: string } };
  monthLabel?: {
    fontSize?: number;
    formatter?: (p: { nameMap: string }) => string;
  };
  dayLabel?: { fontSize?: number };
  yearLabel?: { show?: boolean; fontSize?: number };
};

type SeriesConfig = {
  type?: string;
  coordinateSystem?: string;
  calendarIndex?: number;
  data?: unknown[];
};

type OptionShape = {
  baseOption?: {
    calendar?: CalendarConfig[];
    series?: SeriesConfig[];
    visualMap?: {
      show?: boolean;
      min?: number;
      max?: number;
      text?: unknown[];
      inRange?: { color?: unknown };
    };
    tooltip?: { trigger?: string };
  };
  media?: {
    query?: { maxWidth?: number };
    option?: { calendar?: CalendarConfig[] };
  }[];
};

function option(
  props: Partial<CalendarHeatmapProps> = {},
  model: CalendarModel = MODEL,
): OptionShape {
  return toCalendarOption(
    model,
    { ...PROPS, ...props },
    LIGHT_CHART_TOKENS,
  ) as OptionShape;
}

const base = (opt: OptionShape) => opt.baseOption ?? {};

describe("toCalendarOption", () => {
  it("draws one calendar and one heatmap series per year, in order", () => {
    const opt = option({}, TWO_YEARS);
    expect(base(opt).calendar?.map((c) => c.range)).toEqual(["2025", "2026"]);
    expect(base(opt).series).toHaveLength(2);
    expect(base(opt).series?.map((s) => s.calendarIndex)).toEqual([0, 1]);
    expect(base(opt).series?.every((s) => s.type === "heatmap")).toBe(true);
    expect(
      base(opt).series?.every((s) => s.coordinateSystem === "calendar"),
    ).toBe(true);
  });

  it("keeps each year's days in its own series as [day, value] pairs", () => {
    const opt = option({}, TWO_YEARS);
    expect(base(opt).series?.[0]?.data).toEqual([["2025-12-31", 1]]);
    expect(base(opt).series?.[1]?.data).toEqual([["2026-01-01", 4]]);
  });

  it("splits the host height into equal bands, the grid centred in each", () => {
    // One year: a 262 px area, 24 px cells, so the 70 px of slack splits
    // above and below the grid (24 + 35).
    expect(base(option({ height: 300 }, MODEL)).calendar?.[0]?.top).toBe(59);

    // Two years: a 131 px band each, 15 px cells, 2 px of slack — 156.
    const two = base(option({ height: 300 }, TWO_YEARS));
    expect(two.calendar?.[1]?.top).toBe(156);
  });

  it("caps a single year's cells at 24 px and floors a crowded grid at 6", () => {
    const tall = base(option({ height: 600 }, MODEL));
    expect(tall.calendar?.[0]?.cellSize?.[1]).toBe(24);

    const crowded: CalendarModel = {
      years: [2021, 2022, 2023, 2024, 2025, 2026],
      days: [
        { day: "2021-01-01", value: 1 },
        { day: "2026-01-01", value: 2 },
      ],
      min: 1,
      max: 2,
    };
    const tight = base(option({ height: 300 }, crowded));
    expect(tight.calendar?.[0]?.cellSize?.[1]).toBe(6);
  });

  it("paints the blank grid transparent inside the token border", () => {
    const calendar = base(option()).calendar?.[0];
    expect(calendar?.itemStyle?.color).toBe("transparent");
    expect(calendar?.itemStyle?.borderWidth).toBe(0.5);
    expect(calendar?.itemStyle?.borderColor).toBe("#e7e5e4");
    expect(calendar?.splitLine).toEqual({
      show: true,
      lineStyle: { color: "#e7e5e4" },
    });
  });

  it("drives the colour strip from the observed min/max", () => {
    const visualMap = base(option()).visualMap;
    expect(visualMap?.min).toBe(2);
    expect(visualMap?.max).toBe(5);
    expect(visualMap?.inRange?.color).toEqual(["#009cee", "#004b76"]);
  });

  it("labels the strip ends with valueFmt and hides it on legend=false", () => {
    const shown = base(option({ valueFmt: "num0" })).visualMap;
    expect(shown?.text).toEqual(["5", "2"]);
    expect(base(option({ legend: false })).visualMap?.show).toBe(false);
  });

  it("expands a lone colorScale colour into a floor-clearing ramp", () => {
    const visualMap = base(option({ colorScale: "#f59e0b" })).visualMap;
    expect(visualMap?.inRange?.color).toEqual(["#c4800a", "#563a04"]);
  });

  it("prints a whole-count measure whole, with no format given", () => {
    const opt = option();
    expect(base(opt).visualMap?.text).toEqual(["5", "2"]);
    const html = tooltipFormatter(base(opt))({ value: ["2026-07-07", 5] });
    expect(html).toContain("orders: 5");
    expect(html).not.toContain("5.00");
  });

  it("keeps a fractional measure's decimals", () => {
    const fractional: CalendarModel = {
      years: [2026],
      days: [
        { day: "2026-07-06", value: 0.8 },
        { day: "2026-07-07", value: 55.9 },
      ],
      min: 0.8,
      max: 55.9,
    };
    const opt = option({}, fractional);
    expect(base(opt).visualMap?.text).toEqual(["55.9", "0.8"]);
    const html = tooltipFormatter(base(opt))({ value: ["2026-07-06", 0.8] });
    expect(html).toContain("orders: 0.8");
  });

  it("formats the tooltip's day and value", () => {
    const opt = option({ valueFmt: "num0" });
    expect(base(opt).tooltip?.trigger).toBe("item");
    const html = tooltipFormatter(base(opt))({ value: ["2026-07-06", 5] });
    expect(html).toContain("2026-07-06");
    expect(html).toContain("orders");
    expect(html).toContain("5");
  });

  it("escapes html in the tooltip", () => {
    const html = tooltipFormatter(base(option()))({
      value: ["<b>2026-07-06</b>", 5],
    });
    // The formatter's own bold wrapper is markup; the cell's is data.
    expect(html).not.toContain("<b>2026");
    expect(html).toContain("&lt;b&gt;");
  });

  it("describes the chart in the aria label", () => {
    expect(ariaDescription(base(option()))).toBe(
      "calendar heatmap of orders by order_date",
    );
  });

  it("shrinks the labels below 400 px wide", () => {
    const opt = option({ height: 300 }, TWO_YEARS);
    const media = opt.media?.[0];
    expect(media?.query?.maxWidth).toBe(400);
    expect(media?.option?.calendar).toHaveLength(2);
    expect(media?.option?.calendar?.[0]?.monthLabel?.fontSize).toBe(10);
    expect(
      media?.option?.calendar?.[0]?.monthLabel?.formatter?.({
        nameMap: "July",
      }),
    ).toBe("J");
    // The mobile band keeps the year range and position.
    expect(media?.option?.calendar?.[1]?.range).toBe("2026");
    expect(media?.option?.calendar?.[1]?.top).toBe(156);
  });

  it("throws a FormatError for a bad valueFmt before any day exists", () => {
    expect(() =>
      toCalendarOption(
        { years: [], days: [], min: 0, max: 0 },
        { ...PROPS, valueFmt: "nope" },
        LIGHT_CHART_TOKENS,
      ),
    ).toThrow(FormatError);
  });
});
