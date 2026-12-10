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
  readonly labelLayout?: { readonly hideOverlap?: boolean };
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
): SankeyOptionProbe {
  return toSankeyOption(
    toSankey(rows, {
      source: props.source,
      target: props.target,
      value: props.value,
    }),
    props,
    LIGHT_CHART_TOKENS,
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
    // 68% leaves the longest node name whole in a 375 px column.
    expect(series.width).toBe("68%");
  });

  it("draws one node per distinct endpoint and one link per retained row", () => {
    const series = sankeySeries(probe());

    expect(series.data).toEqual([
      { name: "Direct" },
      { name: "Visit" },
      { name: "Purchase" },
      { name: "Marketplace" },
    ]);
    expect(series.links).toEqual([
      { source: "Direct", target: "Visit", value: 620 },
      { source: "Direct", target: "Purchase", value: 180 },
      { source: "Marketplace", target: "Visit", value: 380 },
    ]);
  });

  it("colours a link from its source and highlights a node's neighbourhood", () => {
    const series = sankeySeries(probe());

    expect(series.lineStyle).toEqual({ color: "source" });
    expect(series.emphasis).toEqual({ focus: "adjacency" });
    expect(series.labelLayout).toEqual({ hideOverlap: true });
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
    expect(series.data?.[1]?.itemStyle).toBeUndefined();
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
