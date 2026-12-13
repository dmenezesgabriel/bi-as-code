import { describe, expect, it } from "vitest";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import type { Row } from "../../data/types";
import { ColumnError, FormatError } from "../value/types";
import { SECOND_AXIS_RESERVE_PX } from "./second-axis";
import { toComboOption, toComboSeries } from "./to-combo-option";
import type { ComboChartProps, ComboMeasure } from "./types";

const QUARTERS: Row[] = [
  { quarter: "Q1", revenue: 1_200_000, margin: 0.32, orders: 4_100 },
  { quarter: "Q2", revenue: 1_480_000, margin: 0.35, orders: 4_700 },
  { quarter: "Q3", revenue: 1_310_000, margin: 0.29, orders: 4_400 },
];

const REVENUE: ComboMeasure = { y: "revenue", mark: "bar" };
const MARGIN: ComboMeasure = {
  y: "margin",
  mark: "line",
  axis: "y2",
  fmt: "pct0",
};

const ONE_MEASURE: ComboChartProps = {
  data: "quarters",
  x: "quarter",
  measures: [REVENUE],
};
const TWO_AXES: ComboChartProps = {
  ...ONE_MEASURE,
  measures: [{ ...REVENUE, fmt: "usd0" }, MARGIN],
};

interface AxisProbe {
  readonly type?: string;
  readonly data?: readonly unknown[];
  readonly position?: string;
  readonly splitLine?: { readonly show?: boolean };
  readonly axisLabel?: { readonly formatter?: (value: unknown) => string };
}

interface SeriesProbe {
  readonly name?: string;
  readonly type?: string;
  readonly yAxisIndex?: number;
  readonly barMaxWidth?: number;
  readonly symbolSize?: number;
  readonly areaStyle?: unknown;
  readonly data?: readonly (readonly unknown[])[];
}

interface ComboOptionProbe {
  readonly grid?: { readonly right?: number };
  readonly xAxis?: AxisProbe;
  readonly yAxis?: readonly AxisProbe[];
  readonly series?: readonly SeriesProbe[];
  readonly legend?: unknown;
  readonly tooltip?: { readonly formatter?: (params: unknown) => string };
  readonly aria?: { readonly label?: { readonly description?: string } };
}

/** The option one props bag builds over the quarter fixture. */
function probe(
  props: ComboChartProps = ONE_MEASURE,
  rows: readonly Row[] = QUARTERS,
): ComboOptionProbe {
  const model = toComboSeries(rows, {
    x: props.x,
    measures: props.measures,
  });
  return toComboOption(model, props, LIGHT_CHART_TOKENS) as ComboOptionProbe;
}

function seriesAt(option: ComboOptionProbe, index: number): SeriesProbe {
  const series = option.series?.[index];
  if (series === undefined) throw new Error(`no series at ${index}`);
  return series;
}

function tickFormatter(axis: AxisProbe | undefined): (v: unknown) => string {
  const formatter = axis?.axisLabel?.formatter;
  if (formatter === undefined) throw new Error("axis has no tick formatter");
  return formatter;
}

function tooltipFormatter(option: ComboOptionProbe): (p: unknown) => string {
  const formatter = option.tooltip?.formatter;
  if (formatter === undefined) throw new Error("no tooltip formatter");
  return formatter;
}

describe("toComboSeries", () => {
  it("pivots the declared measures onto one x domain, in measure order", () => {
    const model = toComboSeries(QUARTERS, {
      x: "quarter",
      measures: [REVENUE, MARGIN],
    });

    expect(model.xDomain).toEqual(["Q1", "Q2", "Q3"]);
    expect(model.series.map((series) => series.name)).toEqual([
      "revenue",
      "margin",
    ]);
    expect(model.series[0]?.data).toEqual([
      ["Q1", 1_200_000],
      ["Q2", 1_480_000],
      ["Q3", 1_310_000],
    ]);
  });

  it("never projects a column the measures do not declare", () => {
    const model = toComboSeries(QUARTERS, {
      x: "quarter",
      measures: [REVENUE],
    });

    expect(model.series).toHaveLength(1);
    expect(model.series[0]?.name).toBe("revenue");
  });

  it("bands a numeric x when a bar measure is declared, and keeps it continuous otherwise", () => {
    const rows: Row[] = [
      { week: 1, revenue: 10, margin: 0.2 },
      { week: 2, revenue: 12, margin: 0.3 },
    ];
    const bar = toComboSeries(rows, { x: "week", measures: [REVENUE] });
    const line = toComboSeries(rows, {
      x: "week",
      measures: [{ y: "margin", mark: "line" }],
    });

    expect(bar.xType).toBe("category");
    expect(line.xType).toBe("value");
  });

  it("throws ColumnError naming the absent column and the available ones", () => {
    expect(() =>
      toComboSeries(QUARTERS, {
        x: "quarter",
        measures: [{ y: "profit", mark: "bar" }],
      }),
    ).toThrowError(ColumnError);
    expect(() =>
      toComboSeries(QUARTERS, {
        x: "quarter",
        measures: [{ y: "profit", mark: "bar" }],
      }),
    ).toThrowError(
      'column "profit" is not in the result — available: quarter, revenue, margin, orders',
    );
  });
});

describe("toComboOption", () => {
  it("draws each declared measure exactly once, in measure order", () => {
    const option = probe(TWO_AXES);

    expect(option.series).toHaveLength(2);
    expect(option.series?.map((series) => series.name)).toEqual([
      "revenue",
      "margin",
    ]);
  });

  it("never draws a model series the measures do not declare", () => {
    const model = toComboSeries(QUARTERS, {
      x: "quarter",
      measures: [REVENUE, { y: "orders", mark: "bar" }],
    });
    const option = toComboOption(
      model,
      ONE_MEASURE,
      LIGHT_CHART_TOKENS,
    ) as ComboOptionProbe;

    expect(option.series).toHaveLength(1);
    expect(option.series?.[0]?.name).toBe("revenue");
  });

  it("maps each mark to its echarts type and keeps every point on the shared x", () => {
    const option = probe({
      ...ONE_MEASURE,
      measures: [
        REVENUE,
        { y: "orders", mark: "line" },
        { y: "margin", mark: "area", axis: "y2" },
      ],
    });

    expect(seriesAt(option, 0).type).toBe("bar");
    expect(seriesAt(option, 0).barMaxWidth).toBe(60);
    expect(seriesAt(option, 1).type).toBe("line");
    expect(seriesAt(option, 2).type).toBe("line");
    expect(seriesAt(option, 2).areaStyle).toEqual({});
    expect(seriesAt(option, 1).data).toHaveLength(3);
  });

  it("draws a scatter mark as scatter points", () => {
    const option = probe({
      ...ONE_MEASURE,
      measures: [{ y: "orders", mark: "scatter" }],
    });

    expect(seriesAt(option, 0).type).toBe("scatter");
    expect(seriesAt(option, 0).symbolSize).toBe(9);
  });

  it("puts a y2 measure on a right axis with no gridlines and reserves its gutter", () => {
    const option = probe(TWO_AXES);

    expect(option.yAxis).toHaveLength(2);
    expect(option.yAxis?.[1]).toMatchObject({
      type: "value",
      position: "right",
      splitLine: { show: false },
    });
    expect(seriesAt(option, 1).yAxisIndex).toBe(1);
    expect(option.grid?.right).toBe(SECOND_AXIS_RESERVE_PX);
  });

  it("keeps one axis and the default gutter when no measure declares y2", () => {
    const option = probe({
      ...ONE_MEASURE,
      measures: [{ y: "orders", mark: "line" }],
    });

    expect(option.yAxis).toHaveLength(1);
    expect(seriesAt(option, 0).yAxisIndex).toBe(0);
    expect(option.grid?.right).toBe(16);
  });

  it("formats each axis' ticks with the first measure on it that declares a fmt", () => {
    const option = probe(TWO_AXES);

    expect(tickFormatter(option.yAxis?.[0])(1_200_000)).toBe("$1,200,000");
    expect(tickFormatter(option.yAxis?.[1])(0.32)).toBe("32%");
  });

  it("formats each tooltip row with its own measure's fmt, and escapes the title", () => {
    const html = tooltipFormatter(probe(TWO_AXES))([
      { seriesName: "revenue", value: ["<Q1>", 1_200_000], marker: "*" },
      { seriesName: "margin", value: ["<Q1>", 0.32], marker: "*" },
    ]);

    expect(html).toBe("&lt;Q1&gt;<br/>* revenue: $1,200,000<br/>* margin: 32%");
  });

  it("shows the legend once there is more than one measure, or when pinned", () => {
    expect(probe(ONE_MEASURE).legend).toBeUndefined();
    expect(probe(TWO_AXES).legend).toEqual({ top: 0 });
    expect(probe({ ...ONE_MEASURE, legend: true }).legend).toEqual({ top: 0 });
    expect(probe({ ...TWO_AXES, legend: false }).legend).toBeUndefined();
  });

  it("throws FormatError for a bogus measure fmt before any row exists", () => {
    const empty = toComboSeries([], { x: "quarter", measures: [REVENUE] });

    expect(() =>
      toComboOption(
        empty,
        {
          ...ONE_MEASURE,
          measures: [{ ...REVENUE, fmt: "bogus" }],
        },
        LIGHT_CHART_TOKENS,
      ),
    ).toThrowError(FormatError);
  });

  it("throws FormatError for a bogus xFmt against a real x cell", () => {
    expect(() => probe({ ...ONE_MEASURE, xFmt: "bogus" })).toThrowError(
      FormatError,
    );
  });

  it("describes the chart for aria, naming the second-axis measures", () => {
    expect(probe(TWO_AXES).aria?.label?.description).toBe(
      "combo chart of revenue, margin by quarter, margin on the second axis",
    );
    expect(probe(ONE_MEASURE).aria?.label?.description).toBe(
      "combo chart of revenue by quarter",
    );
  });
});

interface ComboReferenceSeries {
  readonly name?: string;
  readonly yAxisIndex?: number;
  readonly silent?: boolean;
  readonly markLine?: {
    readonly data?: readonly { readonly yAxis?: unknown }[];
  };
}

interface ComboAxisExtent {
  readonly max?: number | ((extent: { min: number; max: number }) => number);
}

describe("toComboOption reference marks", () => {
  it("draws a y2 reference on the second axis and widens only that axis", () => {
    const model = toComboSeries(QUARTERS, {
      x: "quarter",
      measures: TWO_AXES.measures,
    });
    const option = toComboOption(model, TWO_AXES, LIGHT_CHART_TOKENS, [
      { kind: "line", y: 0.9, axis: "y2", label: "Ceiling" },
    ]) as ComboOptionProbe & { yAxis?: readonly ComboAxisExtent[] };

    const overlay = option.series?.at(-1) as ComboReferenceSeries;
    expect(overlay.yAxisIndex).toBe(1);
    expect(overlay.silent).toBe(true);
    expect(overlay.markLine?.data).toEqual([{ yAxis: 0.9 }]);

    const second = option.yAxis?.[1]?.max;
    const max =
      typeof second === "function" ? second({ min: 0, max: 0.35 }) : second;
    expect(max).toBeCloseTo(0.9, 6);
  });

  it("pins the legend to the measures, never to an overlay", () => {
    const model = toComboSeries(QUARTERS, {
      x: "quarter",
      measures: TWO_AXES.measures,
    });
    const option = toComboOption(
      model,
      { ...TWO_AXES, legend: true },
      LIGHT_CHART_TOKENS,
      [{ kind: "line", y: 1000 }],
    ) as ComboOptionProbe;

    expect(option.legend).toEqual({ top: 0, data: ["revenue", "margin"] });
  });
});
