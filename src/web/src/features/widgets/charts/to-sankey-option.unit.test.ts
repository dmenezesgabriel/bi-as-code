import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { FormatError } from "../value/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { ariaDescription } from "./series-chart.fixture";
import { toSankey } from "./to-sankey";
import { toSankeyOption } from "./to-sankey-option";
import type { SankeyChartProps } from "./types";

/** Two channels flowing into two stages, three retained links. */
const FLOW_ROWS: readonly Row[] = [
  { channel: "Direct", stage: "Visit", sessions: 620 },
  { channel: "Direct", stage: "Purchase", sessions: 180 },
  { channel: "Marketplace", stage: "Visit", sessions: 380 },
];

/** The same flow with a third channel, whose filter can drop it. */
const FULL_FLOW_ROWS: readonly Row[] = [
  ...FLOW_ROWS,
  { channel: "Partner", stage: "Visit", sessions: 90 },
];

const PROPS = {
  data: "session_flow",
  source: "channel",
  target: "stage",
  value: "sessions",
} as const;

interface SankeyNode {
  readonly name?: string;
  readonly itemStyle?: { readonly color?: string };
}

interface SankeyLink {
  readonly source?: string;
  readonly target?: string;
  readonly value?: number;
}

/** The geometry a label-layout callback reads for one label. */
interface LabelLayoutProbe {
  readonly dataType?: string;
  readonly rect?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly labelRect?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

interface SankeySeries {
  readonly type?: string;
  readonly left?: string;
  readonly top?: string;
  readonly width?: string;
  readonly bottom?: string;
  readonly nodeAlign?: string;
  readonly orient?: string;
  readonly nodeGap?: number;
  readonly nodeWidth?: number;
  readonly layoutIterations?: number;
  readonly emphasis?: { readonly focus?: string };
  readonly labelLayout?: (param: LabelLayoutProbe) => {
    readonly hideOverlap?: boolean;
    readonly dx?: number;
  };
  readonly lineStyle?: { readonly color?: string };
  readonly label?: {
    readonly show?: boolean;
    readonly position?: string;
    readonly color?: string;
    readonly formatter?: (param: unknown) => string;
  };
  readonly edgeLabel?: {
    readonly show?: boolean;
    readonly color?: string;
    readonly textBorderColor?: string;
    readonly textBorderWidth?: number;
    readonly lineHeight?: number;
    readonly formatter?: (param: unknown) => string;
  };
  readonly data?: readonly SankeyNode[];
  readonly links?: readonly SankeyLink[];
}

interface SankeyOptionProbe {
  readonly series?: readonly SankeySeries[];
  readonly tooltip?: {
    readonly trigger?: string;
    readonly formatter?: (param: unknown) => string;
  };
  readonly animation?: boolean;
}

function probe(
  props: SankeyChartProps = PROPS,
  rows: readonly Row[] = FLOW_ROWS,
  domain?: readonly Row[],
): SankeyOptionProbe {
  const spec = {
    source: props.source,
    target: props.target,
    value: props.value,
  };
  return toSankeyOption(
    toSankey(rows, spec),
    props,
    LIGHT_CHART_TOKENS,
    domain === undefined ? undefined : toSankey(domain, spec),
  ) as SankeyOptionProbe;
}

function sankeySeries(option: SankeyOptionProbe): SankeySeries {
  const first = option.series?.[0];
  if (!first) throw new Error("sankey series missing");
  return first;
}

function tooltipHtml(option: SankeyOptionProbe, param: unknown): string {
  const formatter = option.tooltip?.formatter;
  if (!formatter) throw new Error("tooltip formatter missing");
  return formatter(param);
}

describe("toSankeyOption", () => {
  it("lays the flows out left to right and keeps the query's node order", () => {
    const series = sankeySeries(probe());

    expect(series.type).toBe("sankey");
    expect(series.orient).toBe("horizontal");
    expect(series.nodeAlign).toBe("justify");
    expect(series.nodeGap).toBe(10);
    expect(series.nodeWidth).toBe(20);
    expect(series.layoutIterations).toBe(0);
    expect(series.left).toBe("2%");
    // 62% leaves the longest node name whole in the narrowest host, a card
    // at 375 px (293 px of chart).
    expect(series.width).toBe("62%");
  });

  it("draws one node per distinct endpoint and one link per retained row", () => {
    const series = sankeySeries(probe());

    // Each name is painted the palette slot its own column gives it — the
    // source column first, then the target column — never a slot derived
    // from where the row happens to sit.
    expect(series.data).toEqual([
      {
        name: "Direct",
        itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
      },
      {
        name: "Visit",
        itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
      },
      {
        name: "Purchase",
        itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
      },
      {
        name: "Marketplace",
        itemStyle: { color: LIGHT_CHART_TOKENS.series[1] },
      },
    ]);
    expect(series.links).toEqual([
      { source: "Direct", target: "Visit", value: 620 },
      { source: "Direct", target: "Purchase", value: 180 },
      { source: "Marketplace", target: "Visit", value: 380 },
    ]);
  });

  it("keeps a channel's colour when a filter drops the others", () => {
    const withoutMarketplace: readonly Row[] = [
      { channel: "Direct", stage: "Visit", sessions: 620 },
      { channel: "Partner", stage: "Purchase", sessions: 90 },
    ];
    const series = sankeySeries(
      probe(PROPS, withoutMarketplace, FULL_FLOW_ROWS),
    );

    // Direct is the first channel of the full flow and Partner the last;
    // dropping Marketplace must not shift either of them.
    expect(series.data?.[0]).toEqual({
      name: "Direct",
      itemStyle: { color: LIGHT_CHART_TOKENS.series[0] },
    });
    expect(series.data?.find((node) => node.name === "Partner")).toEqual({
      name: "Partner",
      itemStyle: { color: LIGHT_CHART_TOKENS.series[2] },
    });
  });

  it("colours a link from its source and highlights a node's neighbourhood", () => {
    const series = sankeySeries(probe());

    expect(series.lineStyle).toEqual({ color: "source" });
    expect(series.emphasis).toEqual({ focus: "adjacency" });
    expect(
      series.labelLayout?.({
        dataType: "edge",
        rect: { x: 0, y: 0, width: 100, height: 10 },
        labelRect: { x: 40, y: 0, width: 20, height: 10 },
      })?.hideOverlap,
    ).toBe(true);
  });

  it("names each node beside it, and paints it when seriesColors names it", () => {
    const series = sankeySeries(
      probe({ ...PROPS, seriesColors: { Direct: "#d55e00" } }),
    );

    expect(series.label).toMatchObject({
      show: true,
      position: "right",
      color: LIGHT_CHART_TOKENS.foreground,
    });
    expect(series.label?.formatter?.({ data: { name: "Direct" } })).toBe(
      "Direct",
    );
    expect(series.data?.[0]?.itemStyle).toEqual({ color: "#d55e00" });
    expect(series.data?.[1]?.itemStyle).toEqual({
      color: LIGHT_CHART_TOKENS.series[0],
    });
  });

  it("labels every edge with its formatted flow", () => {
    const series = sankeySeries(probe({ ...PROPS, valueFmt: "usd0" }));

    expect(series.edgeLabel).toMatchObject({
      show: true,
      color: LIGHT_CHART_TOKENS.foreground,
      textBorderColor: LIGHT_CHART_TOKENS.background,
      textBorderWidth: 2,
    });
    expect(series.edgeLabel?.formatter?.({ data: { value: 620 } })).toBe(
      "$620",
    );
  });

  it("never lets an edge label hide a node's name, and keeps edge labels at their link's end", () => {
    const series = sankeySeries(probe());

    // A node's name is the chart's only reading of what it stands for; an
    // edge label is decoration on a flow, so it yields when the two land on
    // each other, and it sits at the link's right end — the one place the
    // left column's node names cannot reach.
    expect(series.labelLayout?.({ dataType: "node" })).toEqual({
      hideOverlap: false,
    });
    expect(
      series.labelLayout?.({
        dataType: "edge",
        rect: { x: 20, y: 0, width: 200, height: 20 },
        labelRect: { x: 110, y: 0, width: 24, height: 14 },
      }),
    ).toEqual({ hideOverlap: true, dx: 78 });
  });

  it("reserves a line box tall enough to keep neighbouring edge labels apart", () => {
    const series = sankeySeries(probe());

    // ECharts places an edge label at its link's midpoint and hides the ones
    // whose reserved box meets another's; the text is 14 px, so the box
    // leaves a 6 px gap between the labels that survive.
    expect(series.edgeLabel?.lineHeight).toBe(20);
  });

  it("tooltips a link as 'source → target' with its flow", () => {
    const option = probe();
    expect(option.tooltip?.trigger).toBe("item");

    expect(
      tooltipHtml(option, {
        data: { source: "Direct", target: "Visit", value: 620 },
        value: 620,
      }),
    ).toBe("Direct → Visit<br/>sessions: 620");
  });

  it("tooltips a node with the flow through it", () => {
    const option = probe();

    expect(tooltipHtml(option, { data: { name: "Direct" }, value: 800 })).toBe(
      "Direct<br/>sessions: 800",
    );
  });

  it("escapes a node name, which is data", () => {
    const option = probe();

    expect(
      tooltipHtml(option, { data: { name: "<b>Direct</b>" }, value: 5 }),
    ).toBe("&lt;b&gt;Direct&lt;/b&gt;<br/>sessions: 5.00");
  });

  it("validates valueFmt against the flow before painting", () => {
    expect(() => probe({ ...PROPS, valueFmt: "bogus" })).toThrow(FormatError);
  });

  it("builds an option from an empty graph instead of failing", () => {
    const series = sankeySeries(probe(PROPS, []));

    expect(series.data).toEqual([]);
    expect(series.links).toEqual([]);
  });

  it("describes the flow it draws", () => {
    expect(ariaDescription(probe())).toBe(
      "sankey chart of sessions from channel to stage",
    );
  });

  it("paints without animation, as every chart option does", () => {
    expect(probe().animation).toBe(false);
  });
});
