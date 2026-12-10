import { namedDatum } from "./share-option";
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

/** Room beside the right-hand node column for its label. */
const NODE_COLUMN_INSET = "2%";
/**
 * The plotted graph's width; the rest of the box holds the right labels.
 * 68% keeps the longest node name whole at 375 px (the label column gets
 * ~105 px); the 18% beside it clipped "Viewed a product" mid-word.
 */
const GRAPH_WIDTH = "68%";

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
): ChartOption {
  assertSankeyFormats(model, props.valueFmt);
  return {
    series: [seriesOption(model, props, tokens)],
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
): Record<string, unknown> {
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
    labelLayout: { hideOverlap: true },
    edgeLabel: {
      show: true,
      color: tokens.foreground,
      textBorderColor: tokens.background,
      textBorderWidth: 2,
      formatter: (param: TooltipParam) =>
        safeFormat(linkValue(param), props.valueFmt),
    },
    lineStyle: { color: "source" },
    data: model.nodes.map((name) => namedDatum(name, props.seriesColors)),
    links: model.links,
  };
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

/** A node's label. */
function nodeName(param: TooltipParam): string {
  return String(datumOf(param)?.name ?? param.name ?? "");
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
