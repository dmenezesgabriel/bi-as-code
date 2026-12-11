import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toRadarOption } from "./to-radar-option";
import { toRadial } from "./to-radial";
import type { RadarChartProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";
import { legendSelectTarget } from "./use-legend-select";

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
export function RadarChart({
  renderer,
  ...props
}: RadarChartProps): ReactElement {
  const tokens = useChartTokens();
  const spec = {
    category: props.category,
    value: props.value,
    series: props.series,
  };
  return (
    <BoundChart
      {...chartFrameProps(props)}
      select={props.select}
      renderer={renderer}
      model={(rows) => toRadial(rows, spec)}
      domainModel={(rows) => toRadial(rows, spec)}
      isEmpty={(model) => model.categories.length === 0}
      option={(model, domain) => toRadarOption(model, props, tokens, domain)}
      legendTarget={() => legendSelectTarget(props, undefined)}
    />
  );
}
