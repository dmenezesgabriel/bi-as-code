import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { ariaDescription } from "./series-chart.fixture";
import { toCategoryShares } from "./to-category-shares";
import { toFunnelOption } from "./to-funnel-option";
import type { ChartOption, FunnelChartProps } from "./types";

const STAGE_ROWS: readonly Row[] = [
  { stage: "Visited", sessions: 1000 },
  { stage: "Added to cart", sessions: 640 },
  { stage: "Checked out", sessions: 210 },
];

const PROPS = {
  data: "checkout",
  category: "stage",
  value: "sessions",
} as const;

interface FunnelSeries {
  readonly type?: string;
  readonly name?: string;
  readonly sort?: string;
  readonly gap?: number;
  readonly min?: number;
  readonly max?: number;
  readonly left?: string;
  readonly top?: string;
  readonly width?: string;
  readonly label?: {
    readonly show?: boolean;
    readonly position?: string;
    readonly color?: string;
    readonly overflow?: string;
    readonly formatter?: (param: unknown) => string;
  };
  readonly labelLine?: { readonly show?: boolean };
  readonly labelLayout?: (params: {
    readonly dataIndex?: number;
    readonly rect: { readonly width: number };
  }) => {
    readonly width?: number;
    readonly fontSize?: number;
    readonly hideOverlap?: boolean;
  };
  readonly data?: readonly {
    readonly name?: string;
    readonly value?: number;
    readonly itemStyle?: { readonly color?: string };
  }[];
}

interface FunnelOptionProbe {
  readonly series?: readonly FunnelSeries[];
  readonly legend?: { readonly top?: number };
  readonly tooltip?: {
    readonly trigger?: string;
    readonly formatter?: (param: unknown) => string;
  };
}

function probe(
  props: FunnelChartProps = PROPS,
  rows: readonly Row[] = STAGE_ROWS,
): FunnelOptionProbe {
  return toFunnelOption(
    toCategoryShares(rows, { category: props.category, value: props.value }),
    props,
    LIGHT_CHART_TOKENS,
  ) as FunnelOptionProbe;
}

function funnelSeries(option: FunnelOptionProbe): FunnelSeries {
  const first = option.series?.[0];
  if (!first) throw new Error("funnel series missing");
  return first;
}

describe("toFunnelOption", () => {
  it("draws the stages in query order rather than by size", () => {
    const series = funnelSeries(probe());

    expect(series.type).toBe("funnel");
    expect(series.name).toBe("stage");
    expect(series.sort).toBe("none");
    expect(series.min).toBe(0);
    expect(series.max).toBe(1000);
    expect(series.data).toEqual([
      {
        name: "Visited",
        value: 1000,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
      },
      {
        name: "Added to cart",
        value: 640,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
      },
      {
        name: "Checked out",
        value: 210,
        itemStyle: { color: LIGHT_CHART_TOKENS.series[2] },
      },
    ]);
  });

  it("squares the stages off, centred, with a one-pixel gap", () => {
    const series = funnelSeries(probe());

    expect(series.gap).toBe(1);
    expect(series.left).toBe("10%");
    expect(series.width).toBe("80%");
  });

  it("labels each stage inside it with its name and formatted measure", () => {
    const series = funnelSeries(probe({ ...PROPS, valueFmt: "num0" }));

    expect(series.label).toMatchObject({
      show: true,
      position: "inside",
      color: LIGHT_CHART_TOKENS.labelInside,
      overflow: "truncate",
    });
    expect(series.labelLine?.show).toBe(false);
    expect(
      series.labelLayout?.({ dataIndex: 0, rect: { width: 200 } }),
    ).toEqual({ width: 164, hideOverlap: true });
    expect(series.label?.formatter?.({ name: "Visited", value: 1000 })).toBe(
      "Visited\n1,000",
    );
  });

  it("moves the stage names into the legend, leaving the measures inside", () => {
    const series = funnelSeries(
      probe({ ...PROPS, legend: true, valueFmt: "num0" }),
    );

    expect(series.label?.formatter?.({ name: "Visited", value: 1000 })).toBe(
      "1,000",
    );
  });

  it("withholds a label the stage is too narrow to read", () => {
    const series = funnelSeries(probe());

    // The 210-session tail sits at 21px wide at its label's row — three
    // dots of a truncated label would be noise, so the label is withheld;
    // the measure stays in the tooltip and the aria description.
    expect(series.labelLayout?.({ dataIndex: 2, rect: { width: 42 } })).toEqual(
      { fontSize: 0 },
    );
  });

  it("sizes each stage label to the stage's width where the label sits", () => {
    const series = funnelSeries(probe());

    // 1000 of 1000 sessions is 200px wide at the stage's top, 640 is 128px,
    // 210 is 42px; the label sits at the row between a stage and the next,
    // so its room is the average of the two edges.
    expect(
      series.labelLayout?.({ dataIndex: 1, rect: { width: 128 } }),
    ).toMatchObject({ width: 85 });
  });

  it("sizes a growing stage from the wider edge, not the measure's own", () => {
    const series = funnelSeries(
      probe(PROPS, [
        { stage: "Visited", sessions: 100 },
        { stage: "Shared", sessions: 500 },
      ]),
    );

    // echarts sizes the box from the widest edge — here the second stage's
    // 200px — so the first stage's label sits at (40 + 200) / 2.
    expect(
      series.labelLayout?.({ dataIndex: 0, rect: { width: 200 } }),
    ).toMatchObject({ width: 120 });
  });

  it("leaves a label unconstrained when echarts reports no stage index", () => {
    const series = funnelSeries(probe());

    expect(series.labelLayout?.({ rect: { width: 200 } })).toMatchObject({
      width: undefined,
    });
  });

  it("keeps the stage names on the funnel unless a legend is asked for", () => {
    const plain = probe();
    const withLegend = probe({ ...PROPS, legend: true });

    expect(plain.legend).toBeUndefined();
    expect(withLegend.legend).toMatchObject({ top: 0 });
    // The legend claims the top row, so the funnel starts below it.
    expect(plain.series?.[0]?.top).toBe("2%");
    expect(funnelSeries(withLegend).top).toBe("14%");
  });

  it("repaints named stages through seriesColors, leaving the rest on the palette", () => {
    const series = funnelSeries(
      probe({ ...PROPS, seriesColors: { Visited: "#00ff00" } }),
    );

    expect(series.data?.[0]).toEqual({
      name: "Visited",
      value: 1000,
      itemStyle: { color: "#00ff00" },
    });
    expect(series.data?.[1]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.series[1],
    });
  });

  it("reads a stage on hover as its name and formatted measure", () => {
    const option = probe({ ...PROPS, valueFmt: "num0" });

    expect(option.tooltip?.trigger).toBe("item");
    expect(option.tooltip?.formatter?.({ name: "Visited", value: 1000 })).toBe(
      "Visited<br/>sessions: 1,000",
    );
  });

  it("escapes a stage name in the tooltip — cells are data", () => {
    const formatter = probe().tooltip?.formatter;

    expect(formatter?.({ name: "<Visited>", value: 1000 })).toBe(
      "&lt;Visited&gt;<br/>sessions: 1,000",
    );
  });

  it("describes the funnel for aria", () => {
    expect(ariaDescription(probe() as ChartOption)).toBe(
      "funnel chart of sessions by stage",
    );
  });

  it("keeps a non-zero scale for an empty result — the widget shows the empty face", () => {
    const series = funnelSeries(probe(PROPS, []));

    expect(series.data).toEqual([]);
    expect(series.max).toBe(1);
  });

  it("fails a bad valueFmt at option-build time, before the canvas paints", () => {
    expect(() => probe({ ...PROPS, valueFmt: "bogus" })).toThrow(FormatError);
  });
});
