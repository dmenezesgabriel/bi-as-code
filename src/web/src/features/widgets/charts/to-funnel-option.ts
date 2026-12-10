import {
  chartChromeOption,
  describeChart,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import {
  assertShareFormats,
  shareSeriesData,
  shareTooltipHtml,
} from "./share-option";
import type {
  CategorySharesModel,
  ChartOption,
  ChartTokens,
  FunnelChartProps,
} from "./types";

/**
 * Assembles the `setOption` payload for a funnel model: one `funnel` series
 * in the query's order (`sort: "none"` — the fence's `order by` is the
 * stage sequence), each stage labelled inside with its name and formatted
 * measure, an item tooltip and the aria description. The series is sized
 * from the largest stage (`min: 0`, `max: max(values)`), squares its stages
 * off with a one-pixel gap, and starts below the legend row when the author
 * asks for one (a funnel's names live inside the stages by default).
 *
 * @example
 * toFunnelOption(toCategoryShares(rows, { category: "stage", value: "sessions" }), props, tokens)
 */
export function toFunnelOption(
  model: CategorySharesModel,
  props: FunnelChartProps,
  tokens: ChartTokens,
  domain?: CategorySharesModel,
): ChartOption {
  assertShareFormats(model, props.valueFmt);
  const legend = props.legend ?? false;
  return {
    series: [seriesOption(model, props, tokens, legend, domain)],
    // No single palette: a stage takes its `seriesColors` entry or the
    // theme's next colour, so a whole-chart repaint would erase the split.
    ...chartChromeOption(undefined, legend),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) =>
        shareTooltipHtml(param, {
          label: props.value,
          valueFmt: props.valueFmt,
        }),
    },
    aria: {
      enabled: true,
      label: { description: describeChart("funnel", props) },
    },
    animation: false,
  };
}

/**
 * The `funnel` series: stages keep the query's order, sit centred at 80%
 * width, and read their names plus measures from inside labels. A label is
 * truncated to the stage's width where it sits rather than spilling onto
 * the page background, where white text would vanish, and labels that still
 * collide are hidden. The stage names stay on the chart unless a legend
 * claims them.
 */
function seriesOption(
  model: CategorySharesModel,
  props: FunnelChartProps,
  tokens: ChartTokens,
  legend: boolean,
  domain?: CategorySharesModel,
): Record<string, unknown> {
  return {
    name: props.category,
    type: "funnel",
    sort: "none",
    left: "10%",
    width: "80%",
    top: legend ? "14%" : "2%",
    bottom: "2%",
    min: 0,
    max: scaleMax(model),
    gap: 1,
    label: {
      show: true,
      position: "inside",
      color: tokens.labelInside,
      overflow: "truncate",
      formatter: (param: TooltipParam) =>
        legend
          ? safeFormat(param.value, props.valueFmt)
          : `${param.name ?? ""}\n${safeFormat(param.value, props.valueFmt)}`,
    },
    labelLine: { show: false },
    labelLayout: (params: StageLabelLayout) => {
      const width = stageLabelWidth(model, params);
      // A stage too narrow to read more than a dot of its measure gets no
      // label at all: echarts' labelLayout has no hide of its own, and a
      // zero font size is the one style that draws nothing. The measure
      // still reads in the tooltip and the chart's aria description.
      if (width !== undefined && width < MIN_STAGE_LABEL_WIDTH) {
        return { fontSize: 0 };
      }
      return { width, hideOverlap: true };
    },
    data: shareSeriesData(
      model,
      props.seriesColors,
      tokens,
      domain?.shares.map((share) => share.name),
    ),
  };
}

/** The echarts `labelLayout` argument a funnel stage's label arrives with. */
interface StageLabelLayout {
  /** Which stage the label draws; echarts omits it for a label with no datum. */
  readonly dataIndex?: number;
  /** The stage's box — its widest edge, the measure's share of the funnel. */
  readonly rect: { readonly width: number };
}

/** Narrower than this, a truncated label reads as a row of dots. */
const MIN_STAGE_LABEL_WIDTH = 32;

/**
 * The width a stage's inside label may use: the stage's width at the row the
 * label is centred on. `rect.width` is the stage's widest edge, so that row
 * is the average of this stage's edge and the next one's — a stage's bottom
 * edge is the following stage's measure.
 *
 * @example
 * stageLabelWidth(model, { dataIndex: 1, rect: { width: 128 } }); // 85
 */
function stageLabelWidth(
  model: CategorySharesModel,
  { dataIndex, rect }: StageLabelLayout,
): number | undefined {
  if (dataIndex === undefined) return undefined;
  const value = model.shares[dataIndex]?.value ?? 0;
  const next = model.shares[dataIndex + 1]?.value ?? 0;
  const widest = Math.max(value, next);
  if (widest <= 0) return 0;
  return (rect.width * (value + next)) / (2 * widest);
}

/**
 * The funnel's full-width stage: the largest measure. An empty (or
 * all-zero) model keeps a non-zero scale, so echarts never divides a stage
 * by a zero span before the widget swaps in its empty face.
 */
function scaleMax(model: CategorySharesModel): number {
  const largest = model.shares.reduce(
    (max, share) => Math.max(max, share.value),
    0,
  );
  return largest > 0 ? largest : 1;
}
