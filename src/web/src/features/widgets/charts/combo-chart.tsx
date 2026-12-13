import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { collectChartReferences } from "./collect-chart-references";
import { toComboSeries, toComboOption } from "./to-combo-option";
import type { ComboChartProps, ComboSpec } from "./types";
import { seriesBrushAxis } from "./use-brush-select";
import { useChartTokens } from "./use-chart-tokens";

/**
 * The `<ComboChart>` MDX widget: several measures of mixed mark types bound
 * to a named ```sql fence on the same page. `x` names the shared period and
 * each entry of `measures` names a result column, the mark it paints
 * (`bar`/`line`/`area`/`scatter`) and the value axis it reads — `y1` unless
 * `axis="y2"`, the right axis with its own ticks and its own format. There is
 * no `y` and no `series`: a combo draws exactly the measures it declares and
 * groups by nothing. `fmt` lives on the measure, so a two-axis chart carries
 * one unit per axis.
 *
 * Under `select="crossfilter"` a mark click predicates the shared `x` and an
 * interval brush publishes the covered periods, exactly as `<BarChart>` does;
 * the legend toggles marks locally and publishes no clause, because no
 * `series` column is bound. Like every chart it is a registry read — the
 * fence owns the SQL and the order; a filtered-empty fence renders the empty
 * face and a bad column or fmt names itself on the error face.
 *
 * @example
 * <ComboChart data="quarterly_margin" x="quarter" measures={[{ y: "revenue", mark: "bar" }, { y: "margin", mark: "line", axis: "y2" }]} />
 */
export function ComboChart({
  renderer,
  children,
  ...props
}: ComboChartProps): ReactElement {
  const tokens = useChartTokens();
  const references = collectChartReferences(children, {
    secondAxis: props.measures.some((measure) => measure.axis === "y2"),
  });
  return (
    <BoundChart
      {...chartFrameProps(props)}
      references={references}
      select={props.select}
      pointField={props.x}
      renderer={renderer}
      model={(rows) => toComboSeries(rows, comboSpec(props))}
      option={(model, _domain, marks) =>
        toComboOption(model, props, tokens, marks)
      }
      brushAxis={(model) =>
        seriesBrushAxis(model.xType, props.x, model.xDomain)
      }
    />
  );
}

/** The column bindings `toComboSeries` reads, kept apart from the card chrome. */
function comboSpec(props: ComboChartProps): ComboSpec {
  return { x: props.x, measures: props.measures };
}
