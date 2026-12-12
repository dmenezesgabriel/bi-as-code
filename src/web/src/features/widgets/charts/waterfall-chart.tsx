import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toWaterfall } from "./to-waterfall";
import { toWaterfallOption } from "./to-waterfall-option";
import type {
  WaterfallChartProps,
  WaterfallModel,
  WaterfallSpec,
} from "./types";
import { useChartTokens } from "./use-chart-tokens";
import {
  waterfallKeyKinds,
  waterfallKindColours,
  waterfallKindLabel,
  type WaterfallKindColours,
} from "./waterfall-kinds";

/**
 * The `<WaterfallChart>` MDX widget: a running-total bridge bound to a named
 * ```sql fence on the same page. `x`/`y` name result columns and the fence
 * owns the SQL and the bar order; a row whose `barType` column reads
 * `total`/`subtotal` (or whose `x` text is listed in `totals`) is absolute —
 * it spans zero and resets the run — and every other row is a change against
 * it. Unless the last bar is already a total, the chart appends a closing bar
 * labelled `totalLabel`.
 *
 * The bars are one `custom` series, so the engine gives the chart no legend
 * entries: a key row under the plot names the kinds the bridge contains, in
 * Increase / Decrease / Total order, with swatches painted by the same
 * function the bars read. `filters` is its cross-filter surface — a bar spans
 * two running totals, not the `[x, y]` tuple a point click predicates — and a
 * bad column or fmt names itself on the error face.
 *
 * @example
 * <WaterfallChart data="revenue_bridge" x="stage" y="amount" barType="kind" totalLabel="Q2 revenue" />
 */
export function WaterfallChart({
  renderer,
  ...props
}: WaterfallChartProps): ReactElement {
  const tokens = useChartTokens();
  return (
    <BoundChart
      {...chartFrameProps(props)}
      renderer={renderer}
      model={(rows) => toWaterfall(rows, bridgeSpec(props))}
      isEmpty={(model) => model.steps.length === 0}
      option={(model) => toWaterfallOption(model, props, tokens)}
      belowPlot={(model) => (
        <WaterfallKey
          model={model}
          colours={waterfallKindColours(props, tokens)}
        />
      )}
    />
  );
}

/**
 * The kinds a bridge draws, named under the plot. Outside the canvas on
 * purpose: text in the chart engine is invisible to the page's own text,
 * its search and its tests. A bridge with no bars never reaches this — the
 * frame shows the empty face first.
 */
function WaterfallKey({
  model,
  colours,
}: {
  model: WaterfallModel;
  colours: WaterfallKindColours;
}): ReactElement {
  return (
    <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted-foreground">
      {waterfallKeyKinds(model).map((kind) => (
        <li key={kind} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2 rounded-sm"
            style={{ backgroundColor: colours[kind] }}
          />
          {waterfallKindLabel(kind)}
        </li>
      ))}
    </ul>
  );
}

/** The column bindings and bridge rules `toWaterfall` reads, apart from the chrome. */
function bridgeSpec(props: WaterfallChartProps): WaterfallSpec {
  return {
    x: props.x,
    y: props.y,
    barType: props.barType,
    totals: props.totals,
    total: props.total,
    totalLabel: props.totalLabel,
  };
}
