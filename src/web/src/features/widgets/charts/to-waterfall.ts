import type { Row } from "../../data/types";
import { LabelError } from "../value/types";
import { assertColumns, toY } from "./to-series";
import type { WaterfallModel, WaterfallSpec, WaterfallStep } from "./types";

/** Values of the `barType` column that mark a row as a total bar (case-insensitive). */
const TOTAL_MARKERS: readonly string[] = ["total", "subtotal"];
const DEFAULT_TOTAL_LABEL = "Total";

/**
 * Projects result rows into the running-total bridge a waterfall draws.
 * `x`/`y` (and optionally `barType`/`totals`) name result columns; a miss
 * throws `ColumnError` naming it and listing the available ones. The fence
 * owns the SQL and the order, so this never groups or sorts: one bar per row
 * in the query's order. Every row is a change against the running total
 * unless it is marked as a total — by a `barType` cell reading `total`/
 * `subtotal`, or by its x text appearing in `totals` — in which case its
 * value is absolute, the bar spans `0..value`, and the run resets to it. A
 * total with a non-finite value takes the running total, so an "End" row
 * needs no value. Unless the last row is already a total, a computed total
 * labelled `totalLabel` closes the bridge; `total={false}` suppresses it.
 *
 * A row drops out when its x is null (no bar label) or when a change's y is
 * not finite — a bar at zero would claim "no change", which a missing value
 * does not mean. A `totals` entry matching no row throws, naming the entry
 * and the labels the rows do carry.
 *
 * @example
 * toWaterfall(rows, { x: "step", y: "amount", barType: "kind" })
 * // { steps: [{ x: "Opening", kind: "total", value: 1000, start: 0,
 * //              end: 1000, isComputedTotal: false }, …] }
 */
export function toWaterfall(
  rows: readonly Row[],
  spec: WaterfallSpec,
): WaterfallModel {
  if (rows.length === 0) return { steps: [] };
  assertColumns(rows[0] ?? {}, spec.x, [spec.y], spec.barType);
  const steps = bridgeSteps(rows, spec, namedTotals(rows, spec));
  return { steps: withTotalBar(steps, spec) };
}

/**
 * The `totals` labels as a set, after proving each one names a bar. A typo
 * here would silently turn a total into a change, so it fails loudly with
 * the labels the rows actually carry.
 */
function namedTotals(
  rows: readonly Row[],
  spec: WaterfallSpec,
): ReadonlySet<string> {
  const totals = spec.totals ?? [];
  const labels = xLabels(rows, spec.x);
  for (const total of totals) {
    if (!labels.has(total)) {
      throw new LabelError({ label: total, available: [...labels] });
    }
  }
  return new Set(totals);
}

/** Every distinct non-null x cell as the text a `totals` entry matches. */
function xLabels(rows: readonly Row[], x: string): Set<string> {
  const labels = new Set<string>();
  for (const row of rows) {
    const cell = row[x];
    if (cell !== null && cell !== undefined) labels.add(String(cell));
  }
  return labels;
}

/** One step per drawable row, with the running total threaded through. */
function bridgeSteps(
  rows: readonly Row[],
  spec: WaterfallSpec,
  totals: ReadonlySet<string>,
): WaterfallStep[] {
  const steps: WaterfallStep[] = [];
  let running = 0;
  for (const row of rows) {
    const x = row[spec.x];
    if (x === null || x === undefined) continue;
    running = isTotalRow(row, spec, totals)
      ? pushTotal(steps, x, row, spec, running)
      : pushChange(steps, x, row, spec, running);
  }
  return steps;
}

/** A row is a total when its marker column says so or its label is listed. */
function isTotalRow(
  row: Row,
  spec: WaterfallSpec,
  totals: ReadonlySet<string>,
): boolean {
  if (spec.barType !== undefined && isTotalMarker(row[spec.barType])) {
    return true;
  }
  return totals.has(String(row[spec.x]));
}

function isTotalMarker(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  return TOTAL_MARKERS.includes(String(value).trim().toLowerCase());
}

/**
 * Records a total bar from zero and returns the running total it resets to —
 * its own value, or the run so far when the row carries none.
 */
function pushTotal(
  steps: WaterfallStep[],
  x: unknown,
  row: Row,
  spec: WaterfallSpec,
  running: number,
): number {
  const value = toY(row[spec.y]) ?? running;
  steps.push({
    x,
    kind: "total",
    value,
    start: 0,
    end: value,
    isComputedTotal: false,
  });
  return value;
}

/**
 * Records a change against the running total and returns the new total. A
 * change with no finite value draws nothing and leaves the run where it was.
 */
function pushChange(
  steps: WaterfallStep[],
  x: unknown,
  row: Row,
  spec: WaterfallSpec,
  running: number,
): number {
  const delta = toY(row[spec.y]);
  if (delta === null) return running;
  const end = running + delta;
  steps.push({
    x,
    kind: delta < 0 ? "decrease" : "increase",
    value: delta,
    start: running,
    end,
    isComputedTotal: false,
  });
  return end;
}

/** The closing total the chart adds itself, unless the bridge already ends on one. */
function withTotalBar(
  steps: readonly WaterfallStep[],
  spec: WaterfallSpec,
): readonly WaterfallStep[] {
  if (spec.total === false) return steps;
  const last = steps[steps.length - 1];
  if (last === undefined || last.kind === "total") return steps;
  const label = spec.totalLabel ?? DEFAULT_TOTAL_LABEL;
  return [...steps, computedTotal(label, last.end)];
}

function computedTotal(label: string, value: number): WaterfallStep {
  return {
    x: label,
    kind: "total",
    value,
    start: 0,
    end: value,
    isComputedTotal: true,
  };
}
