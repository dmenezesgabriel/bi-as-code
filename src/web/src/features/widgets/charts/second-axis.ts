import type { FormatRange } from "../value/types";
import { yAxisOption } from "./to-option";

/**
 * The right margin a chart with a second value axis reserves for that axis'
 * tick labels: the default 16 px inset plus a 50 px label column, so a
 * formatted tick (`$1,250,000`, `12.5M`) clears the canvas edge.
 */
export const SECOND_AXIS_RESERVE_PX = 66;

/**
 * The value axis a chart reads on its right edge — the same contract as the
 * left axis (one unit per range, the caller's format code) with its gridlines
 * off, because the left axis already draws them. Pair it with
 * `gridOption(legend, SECOND_AXIS_RESERVE_PX)` so the labels have room.
 *
 * @example
 * secondAxisOption({ yFmt: "usd0" }, { min: 0, max: 2_500_000 })
 * // { type: "value", position: "right", splitLine: { show: false },
 * //   axisLabel: { formatter: (v) => "$1,250,000" } }
 */
export function secondAxisOption(
  props: { readonly yTitle?: string; readonly yFmt?: string },
  range?: FormatRange,
): Record<string, unknown> {
  return {
    ...yAxisOption(props, false, range),
    position: "right",
    splitLine: { show: false },
  };
}
