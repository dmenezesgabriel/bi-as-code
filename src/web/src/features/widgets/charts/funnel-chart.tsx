import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toCategoryShares } from "./to-category-shares";
import { toFunnelOption } from "./to-funnel-option";
import type { FunnelChartProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";
import { categoryLegendTarget } from "./use-legend-select";

/**
 * The `<FunnelChart>` MDX widget: an ordered sequence of stages, bound to a
 * named ```sql fence on the same page. `category`/`value` name result
 * columns; the fence's `order by` is the stage sequence (`sort: "none"` —
 * nothing is re-sorted). Stage names sit inside the stages by default, so
 * `legend` is opt-in; with it on, toggling a stage under
 * `select="crossfilter"` publishes `clauseList(category, enabled)` for the
 * page's `filters` consumers. Like every chart it is a registry read — no
 * query of its own; a filtered-empty fence or an all-dropped measure
 * renders the empty face, and a bad column or fmt names it on the error
 * face.
 *
 * @example
 * <FunnelChart data="checkout_stages" category="stage" value="sessions" select="crossfilter" filters={["channel"]} />
 */
export function FunnelChart({
  renderer,
  ...props
}: FunnelChartProps): ReactElement {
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
      option={(model, domain) => toFunnelOption(model, props, tokens, domain)}
      legendTarget={(model) =>
        categoryLegendTarget(props.category, model.categoryValues)
      }
    />
  );
}
