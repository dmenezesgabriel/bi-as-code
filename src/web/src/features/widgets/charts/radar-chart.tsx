import type { ReactElement } from "react";
import { RadialChartFrame } from "./radial-chart-frame";
import { toRadarOption } from "./to-radar-option";
import type { RadarChartProps } from "./types";

/**
 * The `<RadarChart>` MDX widget: one comparable measure across N named
 * axes, bound to a named ```sql fence on the same page. `category`/`value`
 * name result columns and the fence owns the aggregation; the optional
 * `series` draws one polygon per cell value on a grid of shared indicators,
 * so a channel's stages read as one shape. The legend is on exactly when
 * `series` is bound, and under `select="crossfilter"` toggling one publishes
 * `clauseList(series)` for the page's `filters` consumers. Like every chart
 * it is a registry read — no query of its own; a filtered-empty fence
 * renders the empty face, and a bad column or fmt names it on the error
 * face.
 *
 * @example
 * <RadarChart data="session_flow" category="stage" value="sessions" series="channel" select="crossfilter" filters={["channel"]} />
 */
export function RadarChart(props: RadarChartProps): ReactElement {
  return <RadialChartFrame props={props} build={toRadarOption} />;
}
