import type { Row } from "../../data/types";
import { unformattedText } from "../value/format";
import { compareCellValues } from "./sort-rows";
import type {
  PivotAggregate,
  PivotColumn,
  PivotResult,
  PivotSpec,
} from "./types";

/** Above this many distinct pivot values, the widget asks for a filter instead. */
export const MAX_PIVOT_COLUMNS = 100;

const AGGREGATES: readonly PivotAggregate[] = ["sum", "count"];

/** Why a pivot spec cannot render; the widget shows the message as an alert. */
export type PivotErrorReason =
  | "unknown-pivot"
  | "unknown-value"
  | "unknown-key"
  | "reserved-key"
  | "unknown-aggregate"
  | "too-many-columns"
  | "non-numeric-measure";

/**
 * A pivot spec failure a widget renders inline as `role=alert` — an unknown
 * column, an aggregate it does not implement, too many generated columns, or
 * a measure `sum` cannot add — so one bad spec never takes down the page.
 */
export class PivotError extends Error {
  readonly reason: PivotErrorReason;

  constructor(failure: { reason: PivotErrorReason; detail: string }) {
    super(failure.detail);
    this.name = "PivotError";
    this.reason = failure.reason;
  }
}

/**
 * Transposes one result column into generated columns, aggregating the
 * measure in each row-key × pivot-value cell. The row keys are `spec.keys`
 * when given (in order, duplicates dropped), else every result column except
 * `pivot` and `value`; a key the result lacks or one that is the pivot or
 * measure raises a typed error. Rows whose pivot value is null or undefined
 * contribute nothing; an unobserved combination reads `0`; row keys keep
 * first-appearance order and generated columns sort ascending by the table's
 * value comparator. An empty result checks nothing.
 *
 * @example
 * pivotRows(
 *   [{ order_date: "2026-07-06", week: 1, region: "North", orders: 3 }],
 *   { pivot: "region", value: "orders", keys: ["week"] },
 * ) // { rows: [{ week: 1, "pivot:text:North": 3 }], columns: [{ id: "pivot:text:North", title: "North" }] }
 */
export function pivotRows(rows: readonly Row[], spec: PivotSpec): PivotResult {
  const first = rows[0];
  if (first === undefined) return emptyPivot();
  const available = Object.keys(first);
  assertColumn("unknown-pivot", spec.pivot, available);
  assertColumn("unknown-value", spec.value, available);
  const aggregate = resolveAggregate(spec.agg);
  const keyColumns = resolveKeyColumns(spec, available);
  const values = distinctValues(rows, spec.pivot);
  if (values.length > MAX_PIVOT_COLUMNS)
    throw tooMany(spec.pivot, values.length);
  if (values.length === 0) return emptyPivot();
  if (aggregate === "sum") assertNumericMeasure(rows, spec.value);
  const columns = values.map(toColumn);
  return {
    rows: aggregateByKey(rows, spec, aggregate, keyColumns, columns),
    columns,
  };
}

function emptyPivot(): PivotResult {
  return { rows: [], columns: [] };
}

function assertColumn(
  reason: "unknown-pivot" | "unknown-value",
  column: string,
  available: readonly string[],
): void {
  if (available.includes(column)) return;
  throw new PivotError({
    reason,
    detail: `column "${column}" is not in the result — available: ${available.join(", ")}`,
  });
}

/**
 * The row keys a spec names, deduped in first-mention order; absent, every
 * result column except the pivot and measure in query order.
 */
function resolveKeyColumns(
  spec: PivotSpec,
  available: readonly string[],
): string[] {
  const keys = [...new Set(spec.keys ?? keyCandidates(spec, available))];
  for (const key of keys) assertKey(key, spec, available);
  return keys;
}

/** The result columns a row key may name, in query order. */
function keyCandidates(
  spec: PivotSpec,
  available: readonly string[],
): string[] {
  return available.filter((id) => id !== spec.pivot && id !== spec.value);
}

function assertKey(
  key: string,
  spec: PivotSpec,
  available: readonly string[],
): void {
  if (!available.includes(key)) {
    throw new PivotError({
      reason: "unknown-key",
      detail: `row key "${key}" is not in the result — available: ${available.join(", ")}`,
    });
  }
  const expected = keyCandidates(spec, available);
  if (key === spec.pivot) {
    throw new PivotError({
      reason: "reserved-key",
      detail: `row key "${key}" is the pivot column — expected any of: ${expected.join(", ")}`,
    });
  }
  if (key === spec.value) {
    throw new PivotError({
      reason: "reserved-key",
      detail: `row key "${key}" is the measure — expected any of: ${expected.join(", ")}`,
    });
  }
}

function resolveAggregate(agg: PivotSpec["agg"]): PivotAggregate {
  const resolved = agg ?? "sum";
  if (AGGREGATES.includes(resolved)) return resolved;
  throw new PivotError({
    reason: "unknown-aggregate",
    detail: `agg="${resolved}" is not an aggregate — expected one of: ${AGGREGATES.join(", ")}`,
  });
}

function distinctValues(rows: readonly Row[], column: string): unknown[] {
  const seen = new Set<string>();
  const values: unknown[] = [];
  for (const row of rows) {
    const value = row[column];
    if (value == null) continue;
    const label = valueLabel(value);
    if (seen.has(label)) continue;
    seen.add(label);
    values.push(value);
  }
  return values.sort(compareCellValues);
}

function assertNumericMeasure(rows: readonly Row[], column: string): void {
  for (const row of rows) {
    const value = row[column];
    if (value == null) continue;
    if (typeof value === "number" && Number.isFinite(value)) continue;
    throw new PivotError({
      reason: "non-numeric-measure",
      detail: `sum of "${column}" cannot add ${describeValue(value)} — expected a finite number; use agg="count" for non-numeric measures`,
    });
  }
}

function describeValue(value: unknown): string {
  if (typeof value === "string") return `"${value}"`;
  return `${String(value)} (${typeof value})`;
}

function toColumn(value: unknown): PivotColumn {
  return { id: `pivot:${valueLabel(value)}`, title: titleOf(value) };
}

/** The generated header reads like the table's unformatted cell text. */
function titleOf(value: unknown): string {
  if (value instanceof Date && Number.isNaN(value.getTime())) {
    return "Invalid Date";
  }
  return unformattedText(value);
}

function aggregateByKey(
  rows: readonly Row[],
  spec: PivotSpec,
  aggregate: PivotAggregate,
  keyColumns: readonly string[],
  columns: readonly PivotColumn[],
): Row[] {
  const groups = new Map<string, { key: Row; cells: Map<string, number> }>();
  for (const row of rows) {
    const pivotValue = row[spec.pivot];
    if (pivotValue == null) continue;
    const label = rowKeyLabel(row, keyColumns);
    let group = groups.get(label);
    if (group === undefined) {
      group = { key: pickKeys(row, keyColumns), cells: new Map() };
      groups.set(label, group);
    }
    const measure = row[spec.value];
    if (measure == null) continue;
    const id = `pivot:${valueLabel(pivotValue)}`;
    const amount = aggregate === "count" ? 1 : (measure as number);
    group.cells.set(id, (group.cells.get(id) ?? 0) + amount);
  }
  return [...groups.values()].map((group) =>
    outputRow(group.key, group.cells, columns),
  );
}

function pickKeys(row: Row, columns: readonly string[]): Row {
  return Object.fromEntries(columns.map((id) => [id, row[id]]));
}

function rowKeyLabel(row: Row, columns: readonly string[]): string {
  return JSON.stringify(columns.map((id) => valueLabel(row[id])));
}

function outputRow(
  key: Row,
  cells: ReadonlyMap<string, number>,
  columns: readonly PivotColumn[],
): Row {
  const row: Row = { ...key };
  for (const column of columns) {
    row[column.id] = cells.get(column.id) ?? 0;
  }
  return row;
}

/** A cell's type-tagged identity, so `1`, `"1"` and `null` never collide. */
function valueLabel(value: unknown): string {
  if (value == null) return "null";
  if (value instanceof Date) return `date:${value.getTime()}`;
  if (typeof value === "number") return `number:${value}`;
  if (typeof value === "bigint") return `bigint:${value}`;
  if (typeof value === "boolean") return `boolean:${value}`;
  return `text:${String(value)}`;
}

function tooMany(pivot: string, count: number): PivotError {
  return new PivotError({
    reason: "too-many-columns",
    detail: `${count} distinct "${pivot}" values exceed the ${MAX_PIVOT_COLUMNS}-column pivot limit — filter the block to fewer values`,
  });
}
