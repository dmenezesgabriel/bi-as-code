import type { ReactElement } from "react";
import { ChartError } from "./states";
import type {
  ReferenceAreaProps,
  ReferenceLineProps,
  ReferencePointProps,
} from "./types";

/**
 * Where a reference carrier belongs — one sentence shared by all three tags
 * so a stray tag always says the same thing.
 */
const MISUSE =
  "must be a child of <LineChart>, <BarChart>, <AreaChart>, <ComboChart> or <ScatterChart>";

/**
 * The `<ReferenceLine>` MDX tag — a data carrier whose props the enclosing
 * chart reads by child inspection; rendered anywhere else it reports the
 * misuse inline instead of rendering nothing.
 *
 * @example
 * <LineChart data="revenue" x="week" y="amount"><ReferenceLine y={1200} label="Plan" /></LineChart>
 */
export function ReferenceLine(_props: ReferenceLineProps): ReactElement {
  return <ChartError name="ReferenceLine" message={MISUSE} />;
}

/**
 * The `<ReferenceArea>` MDX tag — a band between any bounds given; a child
 * of a supporting chart only.
 *
 * @example
 * <LineChart data="revenue" x="week" y="amount"><ReferenceArea yMin={900} yMax={1100} /></LineChart>
 */
export function ReferenceArea(_props: ReferenceAreaProps): ReactElement {
  return <ChartError name="ReferenceArea" message={MISUSE} />;
}

/**
 * The `<ReferencePoint>` MDX tag — one annotated `[x, y]` coordinate; a
 * child of a supporting chart only.
 *
 * @example
 * <LineChart data="revenue" x="week" y="amount"><ReferencePoint x="2026-08-17" y={1350} /></LineChart>
 */
export function ReferencePoint(_props: ReferencePointProps): ReactElement {
  return <ChartError name="ReferencePoint" message={MISUSE} />;
}
