import {
  clauseInterval,
  clauseList,
  composeAnd,
} from "../../crossfilter/clause";
import type {
  ClauseOptions,
  FilterPredicate,
  SelectionClause,
} from "../../crossfilter/types";
import type { Row } from "../../data/types";

/**
 * The `<TableFilter>` domain: one condition per column (a text value set, a
 * number range or a date range), normalized into a state that serializes to
 * one URL param and compiles to one bound SQL predicate. Written as types so
 * a condition cannot drift into a shape its selector never produces; the
 * parser at the URL boundary is the only place raw input is trusted.
 *
 * @example
 * normalizeTableFilter({ conditions: [{ column: "region", kind: "text", values: ["West"] }] });
 */

/** The kinds a table column can be narrowed by. */
export type FilterableKind = "text" | "number" | "date";

export interface TextColumnCondition {
  readonly column: string;
  readonly kind: "text";
  readonly values: readonly string[];
}

export interface NumberColumnCondition {
  readonly column: string;
  readonly kind: "number";
  readonly min?: number;
  readonly max?: number;
}

export interface DateColumnCondition {
  readonly column: string;
  readonly kind: "date";
  readonly from?: string;
  readonly to?: string;
}

/** One column's narrowing — exactly one per column in a state. */
export type ColumnCondition =
  TextColumnCondition | NumberColumnCondition | DateColumnCondition;

/** The filter's whole value: what its URL param, chips and predicate read. */
export interface TableFilterState {
  readonly conditions: readonly ColumnCondition[];
}

/** No filter at all — the state whose URL param is deleted. */
export const EMPTY_TABLE_FILTER: TableFilterState = {
  conditions: Object.freeze([]),
};

/** A column the filter can offer, named by the result's own id. */
export interface FilterableColumn {
  readonly column: string;
  readonly kind: FilterableKind;
}

/** One distinct text value and how many non-null rows hold it. */
export interface DistinctValue {
  readonly value: string;
  readonly count: number;
}

const DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The kind a cell's value narrows as: a `Date` is a date, a number/bigint a
 * number, a string text. Booleans and anything else are not filterable in
 * this slice.
 *
 * @example
 * columnKind(new Date("2026-01-05")); // "date"
 */
export function columnKind(value: unknown): FilterableKind | undefined {
  if (value instanceof Date) return "date";
  if (typeof value === "number" || typeof value === "bigint") return "number";
  if (typeof value === "string") return "text";
  return undefined;
}

/**
 * Every filterable column of a result, in result order. A column's first
 * non-null cell speaks for the whole column (the same rule the table's
 * formatting uses); a column with no non-null value, or a boolean column,
 * is left out because no selector in this slice can narrow it.
 *
 * @example
 * filterableColumns([{ region: "West", active: true }]);
 * // [{ column: "region", kind: "text" }]
 */
export function filterableColumns(rows: readonly Row[]): FilterableColumn[] {
  const first = rows[0];
  if (first === undefined) return [];
  return Object.keys(first).flatMap((column) => {
    const sample = rows.find((row) => row[column] != null)?.[column];
    const kind = columnKind(sample);
    return kind === undefined ? [] : [{ column, kind }];
  });
}

/**
 * The distinct non-null text values of a column with their row counts,
 * sorted by value. Derived from the already-loaded result, so it issues no
 * query and its counts describe the fence's base rows, not the rows another
 * page filter has already narrowed.
 *
 * @example
 * distinctValues([{ region: "West" }, { region: "West" }], "region");
 * // [{ value: "West", count: 2 }]
 */
export function distinctValues(
  rows: readonly Row[],
  column: string,
): DistinctValue[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = row[column];
    if (value == null) continue;
    const text = String(value);
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => compareText(a.value, b.value));
}

/**
 * The state with every unusable condition removed: empty sets and ranges,
 * malformed fields, reversed ranges, duplicate columns (first wins),
 * duplicate text values and empty strings. Idempotent, so the codec and the
 * rendered state can both pass through it.
 *
 * @example
 * normalizeTableFilter({ conditions: [{ column: "amount", kind: "number", min: 45, max: 40 }] });
 * // EMPTY_TABLE_FILTER
 */
export function normalizeTableFilter(
  state: TableFilterState | undefined,
): TableFilterState {
  if (state === undefined) return EMPTY_TABLE_FILTER;
  const raw = Array.isArray(state.conditions) ? state.conditions : [];
  const seen = new Set<string>();
  const conditions: ColumnCondition[] = [];
  for (const candidate of raw) {
    const condition = sanitizeCondition(candidate);
    if (condition === undefined || seen.has(condition.column)) continue;
    seen.add(condition.column);
    conditions.push(condition);
  }
  return conditions.length === 0 ? EMPTY_TABLE_FILTER : { conditions };
}

/**
 * Drops conditions a result can no longer serve — a column it lacks, or a
 * column whose kind changed since the URL was written. An empty result
 * (loading, or a query that returned no rows) has no columns to check
 * against, so the state passes through and the codec is not erased.
 *
 * @example
 * reconcileTableFilter({ conditions: [{ column: "gone", kind: "text", values: ["x"] }] }, rows);
 * // EMPTY_TABLE_FILTER
 */
export function reconcileTableFilter(
  state: TableFilterState | undefined,
  rows: readonly Row[],
): TableFilterState {
  const normalized = normalizeTableFilter(state);
  if (rows.length === 0) return normalized;
  const kinds = new Map(
    filterableColumns(rows).map(({ column, kind }) => [column, kind]),
  );
  const conditions = normalized.conditions.filter(
    (condition) => kinds.get(condition.column) === condition.kind,
  );
  return conditions.length === 0 ? EMPTY_TABLE_FILTER : { conditions };
}

/**
 * One condition as a bound predicate, or `undefined` when it narrows
 * nothing. Text binds `IN (?, …)`; a number or date range binds
 * `BETWEEN ? AND ?` or one half of it. A reversed range clears, matching
 * the date inputs' rule: a reversed pair must not filter every row out.
 *
 * @example
 * conditionPredicate({ column: "region", kind: "text", values: ["West"] }, { source });
 * // { sql: '"region" IN (?)', params: ["West"] }
 */
export function conditionPredicate(
  condition: ColumnCondition,
  options: ClauseOptions,
): FilterPredicate | undefined {
  switch (condition.kind) {
    case "text":
      return (
        clauseList(condition.column, condition.values, options).predicate ??
        undefined
      );
    case "number":
      if (reversed(condition.min, condition.max)) return undefined;
      return (
        clauseInterval(
          condition.column,
          [condition.min, condition.max],
          options,
        ).predicate ?? undefined
      );
    case "date":
      if (reversed(condition.from, condition.to)) return undefined;
      return (
        clauseInterval(
          condition.column,
          [condition.from, condition.to],
          options,
        ).predicate ?? undefined
      );
  }
}

/**
 * The named filter's clause: every condition ANDed into one bound predicate,
 * with `fields` naming each narrowed column. A state whose conditions all
 * clear publishes a predicate-less clause, so the filter's own selection is
 * emptied instead of narrowing everything away.
 *
 * @example
 * tableFilterClause({ conditions: [regionFilter, amountFilter] }, { source });
 * // predicate: { sql: '("region" IN (?)) AND ("amount" BETWEEN ? AND ?)', … }
 */
export function tableFilterClause(
  state: TableFilterState | undefined,
  options: ClauseOptions,
): SelectionClause {
  const normalized = normalizeTableFilter(state);
  const predicates = normalized.conditions
    .map((condition) => conditionPredicate(condition, options))
    .filter(
      (predicate): predicate is FilterPredicate => predicate !== undefined,
    );
  return {
    source: options.source,
    clients: options.clients,
    fields: normalized.conditions.map((condition) => condition.column),
    value: normalized,
    predicate: composeAnd(predicates) ?? null,
  };
}

/**
 * The state's URL form: one JSON object, or `undefined` when no condition
 * survives, so the param is deleted rather than parked empty.
 *
 * @example
 * serializeTableFilter({ conditions: [regionFilter] });
 * // '{"conditions":[{"column":"region","kind":"text","values":["West"]}]}'
 */
export function serializeTableFilter(
  state: TableFilterState | undefined,
): string | undefined {
  const normalized = normalizeTableFilter(state);
  return normalized.conditions.length === 0
    ? undefined
    : JSON.stringify(normalized);
}

/**
 * The URL form back into a state — `undefined` for malformed JSON, an
 * unknown shape, or a value with no usable condition. A stale condition is
 * dropped, never thrown: a URL written by an older query must still open
 * the page.
 *
 * @example
 * deserializeTableFilter('{"conditions":[{"column":"region","kind":"text","values":["West"]}]}');
 */
export function deserializeTableFilter(
  raw: string | undefined,
): TableFilterState | undefined {
  if (!raw) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const conditions = (parsed as { conditions?: unknown }).conditions;
  if (!Array.isArray(conditions)) return undefined;
  const normalized = normalizeTableFilter({
    conditions: conditions as readonly ColumnCondition[],
  });
  return normalized.conditions.length === 0 ? undefined : normalized;
}

/**
 * Sets one column's condition, replacing it in place when the column already
 * has one; an empty condition removes it. The state is normalized, so a
 * reversed or empty condition can never reach the URL or the predicate.
 *
 * @example
 * setCondition(EMPTY_TABLE_FILTER, { column: "region", kind: "text", values: ["West"] });
 */
export function setCondition(
  state: TableFilterState | undefined,
  next: ColumnCondition,
): TableFilterState {
  const normalized = normalizeTableFilter(state);
  const condition = sanitizeCondition(next);
  if (condition === undefined) return removeCondition(normalized, next.column);
  const existing = normalized.conditions.findIndex(
    (candidate) => candidate.column === condition.column,
  );
  if (existing < 0)
    return { conditions: [...normalized.conditions, condition] };
  return {
    conditions: normalized.conditions.map((candidate, index) =>
      index === existing ? condition : candidate,
    ),
  };
}

/**
 * Removes one column's condition; the last one leaves the empty state.
 *
 * @example
 * removeCondition({ conditions: [regionFilter] }, "region"); // EMPTY_TABLE_FILTER
 */
export function removeCondition(
  state: TableFilterState | undefined,
  column: string,
): TableFilterState {
  const conditions = normalizeTableFilter(state).conditions.filter(
    (condition) => condition.column !== column,
  );
  return conditions.length === 0 ? EMPTY_TABLE_FILTER : { conditions };
}

/**
 * A condition's half of a chip: `is West, North`, `40–45`, `from 2026-01-01`.
 * The column's title is prepended by the caller, which owns the title map.
 *
 * @example
 * describeCondition({ column: "amount", kind: "number", min: 40, max: 45 }); // "40–45"
 */
export function describeCondition(condition: ColumnCondition): string {
  switch (condition.kind) {
    case "text":
      return `is ${condition.values.join(", ")}`;
    case "number":
      return describeBounds(condition.min, condition.max);
    case "date":
      return describeDateBounds(condition.from, condition.to);
  }
}

/**
 * The whole state as one reader-facing line, for a page filter's chip:
 * `Region is West; Amount 40–45`. Empty when nothing survives.
 *
 * @example
 * describeFilterState(state, (column) => formatTitle(column));
 */
export function describeFilterState(
  state: TableFilterState | undefined,
  titleOf: (column: string) => string,
): string {
  return normalizeTableFilter(state)
    .conditions.map(
      (condition) =>
        `${titleOf(condition.column)} ${describeCondition(condition)}`,
    )
    .join("; ");
}

/** Code-unit order, so the list is stable whatever the host locale. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function sanitizeCondition(candidate: unknown): ColumnCondition | undefined {
  if (typeof candidate !== "object" || candidate === null) return undefined;
  const record = candidate as Record<string, unknown>;
  if (typeof record.column !== "string" || record.column === "") {
    return undefined;
  }
  switch (record.kind) {
    case "text":
      return sanitizeText(record.column, record.values);
    case "number":
      return sanitizeNumber(record.column, record.min, record.max);
    case "date":
      return sanitizeDate(record.column, record.from, record.to);
    default:
      return undefined;
  }
}

function sanitizeText(
  column: string,
  rawValues: unknown,
): TextColumnCondition | undefined {
  if (!Array.isArray(rawValues)) return undefined;
  const values = [
    ...new Set(
      rawValues.filter(
        (value): value is string => typeof value === "string" && value !== "",
      ),
    ),
  ];
  return values.length === 0 ? undefined : { column, kind: "text", values };
}

function sanitizeNumber(
  column: string,
  rawMin: unknown,
  rawMax: unknown,
): NumberColumnCondition | undefined {
  const min = finiteOrUndefined(rawMin);
  const max = finiteOrUndefined(rawMax);
  if (min === undefined && max === undefined) return undefined;
  if (reversed(min, max)) return undefined;
  return { column, kind: "number", min, max };
}

function sanitizeDate(
  column: string,
  rawFrom: unknown,
  rawTo: unknown,
): DateColumnCondition | undefined {
  const from = dateOrUndefined(rawFrom);
  const to = dateOrUndefined(rawTo);
  if (from === undefined && to === undefined) return undefined;
  if (reversed(from, to)) return undefined;
  return { column, kind: "date", from, to };
}

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function dateOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && DATE_TEXT.test(value) ? value : undefined;
}

/** A closed range whose ends run backwards — it would match no row. */
function reversed(
  lo: number | string | undefined,
  hi: number | string | undefined,
): boolean {
  if (typeof lo === "number" && typeof hi === "number") return lo > hi;
  if (typeof lo === "string" && typeof hi === "string") return lo > hi;
  return false;
}

function describeBounds(
  min: number | undefined,
  max: number | undefined,
): string {
  if (min !== undefined && max !== undefined) return `${min}–${max}`;
  if (min !== undefined) return `≥ ${min}`;
  return `≤ ${max}`;
}

function describeDateBounds(
  from: string | undefined,
  to: string | undefined,
): string {
  if (from !== undefined && to !== undefined) return `${from}–${to}`;
  if (from !== undefined) return `from ${from}`;
  return `until ${to}`;
}
