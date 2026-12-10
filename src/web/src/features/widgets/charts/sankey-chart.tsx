import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toSankey } from "./to-sankey";
import { toSankeyOption } from "./to-sankey-option";
import type { SankeyChartProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";

/**
 * The `<SankeyChart>` MDX widget: the flow between two columns drawn as one
 * link per row, bound to a named ```sql fence on the same page. `source`
 * and `target` name the endpoint columns and `value` the measured flow; the
 * fence's `group by` owns aggregation and its row order is the layout, with
 * every edge labelled where the labels do not collide (hover reads the rest). The chart is narrowed by `filters` only — a node
 * carries a name, not the tuple point the pointer selection predicates.
 * Like every chart it is a registry read — no query of its own; a
 * filtered-empty fence or an all-dropped flow renders the empty face, and a
 * bad column or fmt names it on the error face.
 *
 * @example
 * <SankeyChart data="session_flow" source="channel" target="stage" value="sessions" filters={["channel"]} />
 */
export function SankeyChart({
  renderer,
  ...props
}: SankeyChartProps): ReactElement {
  const tokens = useChartTokens();
  const spec = {
    source: props.source,
    target: props.target,
    value: props.value,
  };
  return (
    <BoundChart
      {...chartFrameProps(props)}
      renderer={renderer}
      model={(rows) => toSankey(rows, spec)}
      domainModel={(rows) => toSankey(rows, spec)}
      isEmpty={(model) => model.links.length === 0}
      option={(model, domain) => toSankeyOption(model, props, tokens, domain)}
    />
  );
}
