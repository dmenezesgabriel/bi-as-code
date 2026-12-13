import type {
  BrushAxis,
  ChartOption,
  ChartReferenceSpec,
  LegendTarget,
  XAxisKind,
} from "./types";
import { seriesBrushAxis } from "./use-brush-select";
import { legendSelectTarget } from "./use-legend-select";

/** The model fields every cartesian chart's interaction props read. */
interface CartesianModel {
  readonly xType: XAxisKind;
  readonly xDomain: readonly unknown[];
  readonly seriesValues?: ReadonlyMap<string, unknown>;
}

/** The column bindings a cartesian chart's interactions predicate. */
interface CartesianBinding {
  readonly x: string;
  readonly y: string | readonly string[];
  readonly series?: string;
}

/**
 * The `BoundChart` props every cartesian chart shares: the option projection
 * (with the resolved reference marks), the interval brush on `x` and the
 * legend's series target. A chart with a different gesture surface — a combo
 * with no `series`, a histogram with bins — passes its own.
 *
 * @example
 * <BoundChart {...cartesianInteractionProps(props, (model, marks) => toScatterOption(model, props, tokens, marks))} />
 */
export function cartesianInteractionProps<M extends CartesianModel>(
  binding: CartesianBinding,
  buildOption: (
    model: M,
    references?: readonly ChartReferenceSpec[],
  ) => ChartOption,
): {
  readonly option: (
    model: M,
    domain?: M,
    references?: readonly ChartReferenceSpec[],
  ) => ChartOption;
  readonly brushAxis: (model: M) => BrushAxis;
  readonly legendTarget: (model: M) => LegendTarget | undefined;
} {
  return {
    option: (model, _domain, references) => buildOption(model, references),
    brushAxis: (model) =>
      seriesBrushAxis(model.xType, binding.x, model.xDomain),
    legendTarget: (model) => legendSelectTarget(binding, model.seriesValues),
  };
}
