import type { ReactElement } from "react";
import { RadialChartFrame } from "./radial-chart-frame";
import { toPolarOption } from "./to-polar-option";
import type { PolarChartProps } from "./types";

/**
 * The `<PolarChart>` MDX widget: one measure across N named angles, read as
 * a ring, bound to a named ```sql fence on the same page. `category` names
 * the angle and `value` the radius; the fence owns the aggregation and the
 * query's order sets the angle order. The optional `series` draws one bar
 * series per cell value — stacked by default, so each angle's segments add
 * up to its total — and `stack={false}` draws them side by side. The legend
 * is on exactly when `series` is bound, and under `select="crossfilter"`
 * toggling one publishes `clauseList(series)` for the page's `filters`
 * consumers. Like every chart it is a registry read — no query of its own; a
 * filtered-empty fence renders the empty face, and a bad column or fmt names
 * it on the error face.
 *
 * @example
 * <PolarChart data="session_flow" category="stage" value="sessions" series="channel" select="crossfilter" filters={["channel"]} />
 */
export function PolarChart(props: PolarChartProps): ReactElement {
  return <RadialChartFrame props={props} build={toPolarOption} />;
}
