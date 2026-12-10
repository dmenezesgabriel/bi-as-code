import { nameColours, paintedDatum } from "./name-colours";
import {
  describeChart,
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type {
  ChartOption,
  ChartTokens,
  SankeyChartProps,
  SankeyModel,
} from "./types";

/** The datum an engine tooltip/label param carries for a node or a link. */
interface SankeyDatum {
  readonly name?: string;
  readonly source?: string;
  readonly target?: string;
  readonly value?: number;
}

/** What echarts hands a series' `labelLayout` callback for one label. */
interface LabelLayoutParam {
  readonly dataType?: string;
  /** The label's host: a node's rect or a link's bounding box. */
  readonly rect?: LabelBox;
  /** The label's own box before the layout callback moves it. */
  readonly labelRect?: LabelBox;
}

interface LabelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Room beside the right-hand node column for its label. */
const NODE_COLUMN_INSET = "2%";
/**
 * The plotted graph's width; the rest of the box holds the right labels.
 * The label column has to hold the longest node name, and the narrowest
 * host we ship is a card at 375 px (293 px of chart): there 68% ended at
 * 305 px and clipped "Viewed a product" mid-word, while 62% ends at 288 px
 * and leaves it whole. A wider host only gains label room.
 */
const GRAPH_WIDTH = "62%";
/**
 * The line box each edge label reserves. ECharts places a label at its
 * link's midpoint and lets `hideOverlap` drop the ones that land on each
 * other; with only the text's own box reserved, two converging links can
 * stack labels 1–2 px apart, which reads as one number. A 20 px box makes
 * any label that would land within 6 px of another yield, so the ones kept
 * sit a readable distance apart.
 */
const EDGE_LABEL_LINE_HEIGHT = 20;
/**
 * How far inside its link's right end an edge label sits. A midpoint label
 * lands on the left column's node names once the graph is narrow (measured
 * at 375 px: "900" overlapped "Marketplace"), and the link's right end is
 * the one place no node name can reach.
 */
const EDGE_LABEL_INSET = 8;

/**
 * Assembles the `setOption` payload for a sankey: one `sankey` series laid
 * out left to right in the query's node order (`layoutIterations: 0` — the
 * fence's row order is the layout, not an optimisation), every node named
 * beside it, every edge labelled with its formatted flow, source-coloured
 * links, an item tooltip that reads `source → target` for an edge, and the
 * aria description.
 *
 * @example
 * toSankeyOption(toSankey(rows, spec), props, tokens)
 */
export function toSankeyOption(
  model: SankeyModel,
  props: SankeyChartProps,
  tokens: ChartTokens,
  domain?: SankeyModel,
): ChartOption {
  assertSankeyFormats(model, props.valueFmt);
  return {
    series: [seriesOption(model, props, tokens, domain)],
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) => flowTooltipHtml(param, props),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("sankey", props) },
    },
    animation: false,
  };
}

/**
 * The `sankey` series: ten-pixel node gaps and twenty-pixel columns in a
 * fixed horizontal layout, names on the nodes, formatted values on the
 * edges. An edge label sits mostly on the page surface (links are
 * translucent), so it paints in the foreground over a background-coloured
 * halo rather than in the on-mark label colour.
 */
function seriesOption(
  model: SankeyModel,
  props: SankeyChartProps,
  tokens: ChartTokens,
  domain?: SankeyModel,
): Record<string, unknown> {
  const colours = nodeColours(domain ?? model, props.seriesColors, tokens);
  return {
    type: "sankey",
    left: NODE_COLUMN_INSET,
    top: "5%",
    width: GRAPH_WIDTH,
    bottom: "5%",
    orient: "horizontal",
    nodeAlign: "justify",
    nodeGap: 10,
    nodeWidth: 20,
    layoutIterations: 0,
    emphasis: { focus: "adjacency" },
    label: {
      show: true,
      position: "right",
      color: tokens.foreground,
      formatter: (param: TooltipParam) => nodeName(param),
    },
    // A node's name is the chart's only reading of the data it stands for,
    // so it never yields; an edge label yields, and moves to its link's
    // right end, where the reserved line box keeps the survivors apart.
    labelLayout: (params: LabelLayoutParam) =>
      params.dataType === "edge"
        ? { hideOverlap: true, dx: edgeLabelShift(params) }
        : { hideOverlap: false },
    edgeLabel: {
      show: true,
      color: tokens.foreground,
      textBorderColor: tokens.background,
      textBorderWidth: 2,
      lineHeight: EDGE_LABEL_LINE_HEIGHT,
      formatter: (param: TooltipParam) =>
        safeFormat(linkValue(param), props.valueFmt),
    },
    lineStyle: { color: "source" },
    data: model.nodes.map((name) => paintedDatum(name, colours)),
    links: model.links,
  };
}

/**
 * Every node's colour, keyed by name. Each column ranks its own names —
 * the source column first, the target column second — so a channel keeps
 * the slot the channel list gives it (the donut's) and a stage keeps the
 * funnel's, whichever of them the current filter left in the graph.
 * `model.nodes` interleaves the two columns by row, which would hand a
 * channel its target column's slot. A name that is both a source and a
 * target takes its source slot; `seriesColors` wins over either.
 *
 * @example
 * nodeColours({ nodes: ["Direct", "Visit"], links: [{ source: "Direct", target: "Visit" }] }, undefined, tokens)
 * // Map { "Direct" => "#0072b2", "Visit" => "#0072b2" }
 */
function nodeColours(
  model: SankeyModel,
  seriesColors: SankeyChartProps["seriesColors"],
  tokens: ChartTokens,
): ReadonlyMap<string, string> {
  const sources = nameColours(
    distinct(model.links.map((link) => link.source)),
    seriesColors,
    tokens,
  );
  const targets = nameColours(
    distinct(model.links.map((link) => link.target)),
    seriesColors,
    tokens,
  );
  const colours = new Map<string, string>();
  for (const name of model.nodes) {
    colours.set(
      name,
      sources.get(name) ?? targets.get(name) ?? tokens.series[0]!,
    );
  }
  return colours;
}

/** The names in first-appearance order, each once. */
function distinct(names: readonly string[]): readonly string[] {
  return [...new Set(names)];
}

/**
 * A hovered node or edge as tooltip HTML: a node reads its name and the
 * flow through it, a link reads `source → target` and its own measure.
 * Names are data, so every interpolated value is escaped.
 */
function flowTooltipHtml(param: TooltipParam, props: SankeyChartProps): string {
  const data = datumOf(param);
  if (data?.source === undefined) {
    return `${escapeHtml(nodeName(param))}<br/>${flowRow(param.value, props)}`;
  }
  const edge = `${data.source} → ${data.target}`;
  return `${escapeHtml(edge)}<br/>${flowRow(linkValue(param), props)}`;
}

/** The `value: 620` row a tooltip prints for one measure. */
function flowRow(value: unknown, props: SankeyChartProps): string {
  return `${escapeHtml(props.value)}: ${escapeHtml(safeFormat(value, props.valueFmt))}`;
}

/**
 * A node's label.
 */
function nodeName(param: TooltipParam): string {
  return String(datumOf(param)?.name ?? param.name ?? "");
}

/**
 * The horizontal shift that puts an edge label just inside its link's right
 * end. ECharts centres the label on the link, which at phone width lands it
 * on the left column's node name; the link's right end is clear of both
 * columns' names. A callback without geometry (an empty graph) keeps the
 * engine's own placement.
 *
 * @example
 * edgeLabelShift({ dataType: "edge", rect: { x: 0, width: 200 }, … });
 */
function edgeLabelShift(params: LabelLayoutParam): number {
  const link = params.rect;
  const label = params.labelRect;
  if (link === undefined || label === undefined) return 0;
  return Math.round(
    link.x + link.width - EDGE_LABEL_INSET - (label.x + label.width),
  );
}

/** A link's own measure. A node tooltip carries its total on `param.value`. */
function linkValue(param: TooltipParam): number {
  return datumOf(param)?.value ?? 0;
}

function datumOf(param: TooltipParam): SankeyDatum | undefined {
  return param.data as SankeyDatum | undefined;
}

/**
 * Probes `valueFmt` against a representative flow before painting — an
 * empty graph probes `0`, so a typo lands on the error face immediately.
 */
function assertSankeyFormats(
  model: SankeyModel,
  valueFmt: string | undefined,
): void {
  probeFormat(valueFmt, model.links[0]?.value ?? 0);
}
