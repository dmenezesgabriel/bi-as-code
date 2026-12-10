import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toCategoryShares } from "./to-category-shares";
import { toPieOption } from "./to-pie-option";
import type { PieChartProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";
import { categoryLegendTarget } from "./use-legend-select";

/**
 * The `<PieChart>` MDX widget: a category's share of a whole, bound to a
 * named ```sql fence on the same page. `category`/`value` name result
 * columns and the fence owns the aggregation; `innerRadius` draws a donut
 * hole (`0`/unset is a full pie). The legend carries the slice names by
 * default, so under `select="crossfilter"` toggling one publishes
 * `clauseList(category, enabled)` for the page's `filters` consumers. Like
 * every chart it is a registry read — no query of its own; a filtered-empty
 * fence or an all-dropped measure renders the empty face, and a bad column
 * or fmt names it on the error face.
 *
 * @example
 * <PieChart data="channel_mix" category="channel" value="orders" innerRadius={55} select="crossfilter" filters={["channel"]} />
 */
export function PieChart({ renderer, ...props }: PieChartProps): ReactElement {
  const tokens = useChartTokens();
  const spec = { category: props.category, value: props.value };
  return (
    <BoundChart
      {...chartFrameProps(props)}
      select={props.select}
      renderer={renderer}
      model={(rows) => toCategoryShares(rows, spec)}
      domainModel={(rows) => toCategoryShares(rows, spec)}
      isEmpty={(model) => model.shares.length === 0}
      option={(model, domain) => toPieOption(model, props, tokens, domain)}
      legendTarget={(model) =>
        categoryLegendTarget(props.category, model.categoryValues)
      }
    />
  );
}
