import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { chartFrameProps } from "./frame-props";
import { toTreemap } from "./to-treemap";
import { toTreemapOption } from "./to-treemap-option";
import type { TreemapChartProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";

/**
 * The `<Treemap>` MDX widget: a category split drawn as nested rectangles,
 * bound to a named ```sql fence on the same page. `category`/`value` name
 * result columns and the fence owns the aggregation; the optional `group`
 * names the one parent level above them, so a channel's stages nest under a
 * band sized by their sum. `labels` prints each rectangle's formatted
 * measure under its name. The chart is narrowed by `filters` only — a
 * rectangle carries a category name, not the tuple point the pointer
 * selection predicates. Like every chart it is a registry read — no query of
 * its own; a filtered-empty fence or an all-dropped measure renders the
 * empty face, and a bad column or fmt names it on the error face.
 *
 * @example
 * <Treemap data="session_flow" category="stage" value="sessions" group="channel" filters={["channel"]} />
 */
export function Treemap({
  renderer,
  ...props
}: TreemapChartProps): ReactElement {
  const tokens = useChartTokens();
  const spec = {
    category: props.category,
    value: props.value,
    group: props.group,
  };
  return (
    <BoundChart
      {...chartFrameProps(props)}
      renderer={renderer}
      model={(rows) => toTreemap(rows, spec)}
      domainModel={(rows) => toTreemap(rows, spec)}
      isEmpty={(model) =>
        model.kind === "flat"
          ? model.leaves.length === 0
          : model.groups.length === 0
      }
      option={(model, domain) => toTreemapOption(model, props, tokens, domain)}
    />
  );
}
