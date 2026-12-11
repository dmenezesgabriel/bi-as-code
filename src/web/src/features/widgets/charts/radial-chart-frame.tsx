import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toRadial } from "./to-radial";
import type {
  ChartOption,
  ChartTokens,
  RadialChartProps,
  RadialModel,
} from "./types";
import { useChartTokens } from "./use-chart-tokens";
import { legendSelectTarget } from "./use-legend-select";

/**
 * The one drawing a radial chart's option builder contributes: the builder
 * receives the projected model, the chart's props, the theme tokens and the
 * domain model the palette is keyed by.
 */
export type RadialOptionBuilder<P extends RadialChartProps> = (
  model: RadialModel,
  props: P,
  tokens: ChartTokens,
  domain?: RadialModel,
) => ChartOption;

/**
 * The frame `<RadarChart>` and `<PolarChart>` share: bind `data` to the
 * page's query registry, project its rows once into the radial model (and
 * once over the fence's unfiltered rows, so a `filters`-narrowed re-query
 * keeps each name on the colour it owns), show the empty face when the
 * model has no angle, and paint whatever option the chart's own builder
 * assembles. The legend under `select="crossfilter"` predicates `series`,
 * the only gesture a radial chart supports.
 *
 * @example
 * <RadialChartFrame props={props} build={toRadarOption} />
 */
export function RadialChartFrame<P extends RadialChartProps>({
  props,
  build,
}: {
  readonly props: P;
  readonly build: RadialOptionBuilder<P>;
}): ReactElement {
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
      renderer={props.renderer}
      model={(rows) => toRadial(rows, spec)}
      domainModel={(rows) => toRadial(rows, spec)}
      isEmpty={(model) => model.categories.length === 0}
      option={(model, domain) => build(model, props, tokens, domain)}
      legendTarget={() => legendSelectTarget(props, undefined)}
    />
  );
}
