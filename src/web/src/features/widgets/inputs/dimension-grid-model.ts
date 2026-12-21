import { clauseList } from "../../crossfilter/clause";
import type {
  ClauseSource,
  FilterPredicate,
  QueryClient,
  SelectionClause,
} from "../../crossfilter/types";
import type { Row } from "../../data/types";
import { identifier } from "../../data/sql-identifier";
import type { InterpolatedQuery } from "../../pages/interpolate";
import { filterableColumns } from "../table/table-filter-model";
import { coerceNumeric } from "../value/format";

/** The alias one column's value arrives under — the query writes it, the bars read it. */
const DIMENSION_VALUE = "dimension_value";

/** The alias one column's measure arrives under. */
const METRIC_VALUE = "metric_value";

/**
 * A dimension grid's value: one entry per dimension, each holding the values
 * the reader picked in that column. One JSON URL param carries the whole
 * record, the way `<TableFilter>` carries its conditions.
 *
 * @example
 * const value: DimensionGridValue = { region: ["West"], channel: ["Direct"] };
 */
export type DimensionGridValue = Readonly<Record<string, readonly string[]>>;

/** No dimension picked — the state whose URL param is deleted. */
export const EMPTY_DIMENSION_GRID: DimensionGridValue = Object.freeze({});

/**
 * Keys that name the object's own machinery rather than a dimension. A URL
 * is not a safe author, and these land where a column name goes.
 */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** One dimension's picks as the model holds them: non-blank, distinct, in pick order. */
function cleanedPicks(picks: readonly unknown[]): readonly string[] {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const pick of picks) {
    const text = pickText(pick);
    if (text === undefined || seen.has(text)) continue;
    seen.add(text);
    cleaned.push(text);
  }
  return cleaned;
}

/** A pick's text: a string or number as written; anything else is not a value a grid offers. */
function pickText(pick: unknown): string | undefined {
  if (typeof pick === "string") return pick.trim() === "" ? undefined : pick;
  if (typeof pick === "number" && Number.isFinite(pick)) return String(pick);
  return undefined;
}

/** The picks a raw URL-shaped record actually carries, without unsafe keys or empty columns. */
function heldPicks(
  raw: Readonly<Record<string, unknown>>,
): Record<string, readonly string[]> {
  const held: Record<string, readonly string[]> = {};
  for (const [dimension, picks] of Object.entries(raw)) {
    if (UNSAFE_KEYS.has(dimension)) continue;
    const cleaned = cleanedPicks(Array.isArray(picks) ? picks : [picks]);
    if (cleaned.length > 0) held[dimension] = cleaned;
  }
  return held;
}

/**
 * The value's URL form — one JSON object, or `undefined` when nothing is
 * picked, so the param is deleted rather than parked empty.
 *
 * @example
 * serializeDimensionGrid({ region: ["West"] }); // '{"region":["West"]}'
 */
export function serializeDimensionGrid(
  value: DimensionGridValue | undefined,
): string | undefined {
  const held = heldPicks(value ?? {});
  return Object.keys(held).length === 0 ? undefined : JSON.stringify(held);
}

/**
 * The URL form back into a value — `undefined` for malformed JSON, a
 * non-object, or a record with no usable pick. A lone string or number is a
 * one-element pick; null, objects and booleans are dropped, never thrown, so
 * a URL written by hand or by an older build still opens the page.
 *
 * @example
 * deserializeDimensionGrid('{"region":"West"}'); // { region: ["West"] }
 */
export function deserializeDimensionGrid(
  raw: string,
): DimensionGridValue | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return undefined;
  }
  const held = heldPicks(parsed as Readonly<Record<string, unknown>>);
  return Object.keys(held).length === 0 ? undefined : held;
}

/**
 * The value restricted to the dimensions the grid detected, in the detected
 * order. A key the grid never offered is dropped: it came from the URL, and
 * it would land where a column name goes.
 *
 * @example
 * normalizeDimensionGrid({ secret: ["x"], region: ["West"] }, ["region"]);
 * // { region: ["West"] }
 */
export function normalizeDimensionGrid(
  value: DimensionGridValue | undefined,
  dimensions: readonly string[],
): DimensionGridValue {
  const held = heldPicks(value ?? {});
  const normalized: Record<string, readonly string[]> = {};
  for (const dimension of dimensions) {
    if (!Object.hasOwn(held, dimension)) continue;
    normalized[dimension] = held[dimension]!;
  }
  return Object.keys(normalized).length === 0
    ? EMPTY_DIMENSION_GRID
    : normalized;
}

/**
 * One dimension's picks, `[]` when it holds none.
 *
 * @example
 * dimensionGridValueFor({ region: ["West"] }, "region"); // ["West"]
 */
export function dimensionGridValueFor(
  value: DimensionGridValue | undefined,
  dimension: string,
): readonly string[] {
  if (value === undefined || !Object.hasOwn(value, dimension)) return [];
  return value[dimension] ?? [];
}

/** The value with one dimension's picks replaced; no picks drops the dimension. */
function withDimensionPicks(
  value: DimensionGridValue | undefined,
  dimension: string,
  picks: readonly string[],
): DimensionGridValue {
  const next = heldPicks(value ?? {});
  if (picks.length === 0) {
    delete next[dimension];
    return Object.keys(next).length === 0 ? EMPTY_DIMENSION_GRID : next;
  }
  return { ...next, [dimension]: picks };
}

/**
 * A pick added or removed in one column: `multiple` toggles the value in the
 * set, a single-pick column replaces it, and removing the last pick drops
 * the dimension so its clause clears.
 *
 * @example
 * toggleDimensionGridValue({}, "region", "West", true); // { region: ["West"] }
 */
export function toggleDimensionGridValue(
  value: DimensionGridValue | undefined,
  dimension: string,
  pick: string,
  multiple: boolean,
): DimensionGridValue {
  const current = dimensionGridValueFor(value, dimension);
  if (current.includes(pick)) {
    return withDimensionPicks(
      value,
      dimension,
      current.filter((held) => held !== pick),
    );
  }
  return withDimensionPicks(
    value,
    dimension,
    multiple ? [...current, pick] : [pick],
  );
}

/**
 * One column cleared, every other column kept.
 *
 * @example
 * clearDimensionGridValue({ region: ["West"], channel: ["Direct"] }, "region");
 * // { channel: ["Direct"] }
 */
export function clearDimensionGridValue(
  value: DimensionGridValue | undefined,
  dimension: string,
): DimensionGridValue {
  return withDimensionPicks(value, dimension, []);
}

/** How a grid names one dimension's clause — the filter supplies the source and skip set. */
export interface DimensionGridClauseOptions {
  /** The clause's source identity for this dimension; clauses replace by source. */
  readonly sourceFor: (dimension: string) => ClauseSource;
  /** The query clients this dimension's clause must skip — its own column's queries. */
  readonly clientsFor?: (
    dimension: string,
  ) => ReadonlySet<QueryClient> | undefined;
}

/**
 * One list clause per picked dimension, each naming its own column and
 * skipping its own column's clients. Consumers of the filter AND the clauses
 * together; a grid's own per-dimension queries each skip the one clause that
 * would narrow the column they list.
 *
 * @example
 * dimensionGridClauses({ region: ["West"] }, { sourceFor: () => filter });
 * // [{ fields: ["region"], predicate: { sql: '"region" IN (?)', params: ["West"] } }]
 */
export function dimensionGridClauses(
  value: DimensionGridValue | undefined,
  { sourceFor, clientsFor }: DimensionGridClauseOptions,
): readonly SelectionClause[] {
  return Object.entries(value ?? {})
    .filter(([, picks]) => picks.length > 0)
    .map(([dimension, picks]) =>
      clauseList(dimension, picks, {
        source: sourceFor(dimension),
        clients: clientsFor?.(dimension),
      }),
    );
}

/** What one column's aggregate query needs. */
export interface DimensionGridQueryInput {
  /** The fence's interpolated SQL and params — the grid aggregates over it. */
  readonly block: InterpolatedQuery;
  readonly dimension: string;
  /** The authored aggregate expression, inserted as written (`sum(amount)`, default `count(*)`). */
  readonly metric: string;
  /** How many values the column lists; the rest are reachable only by their own pick. */
  readonly limit: number;
  /** Every other clause's predicate, composed by the page's selection. */
  readonly predicate?: FilterPredicate;
  /** Values already picked in this column, pinned below the top N so they stay removable. */
  readonly selected?: readonly string[];
}

/** A limit the page cannot mean (0, a fraction, NaN, infinity) reads as the default. */
function clampLimit(limit: number): number {
  return Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 10;
}

/** The ranking every branch reads: one row per distinct value, top first. */
function rankedSql(
  blockSql: string,
  column: string,
  metric: string,
  where: string,
): string {
  return [
    "with ranked as (",
    `  select ${column} as ${DIMENSION_VALUE},`,
    `         ${metric} as ${METRIC_VALUE},`,
    `         row_number() over (order by ${metric} desc) as rn`,
    `  from (${blockSql}) as grid_source`,
    `  where ${where}`,
    `  group by ${column}`,
    ")",
  ].join("\n");
}

/** The branch that keeps a pick outside the top N in its own column, bound. */
function pinnedSql(selected: readonly string[], limit: number): string {
  if (selected.length === 0) return "";
  const holes = selected.map(() => "?").join(", ");
  return [
    "union all",
    `select ${DIMENSION_VALUE}, ${METRIC_VALUE}`,
    "from ranked",
    `where ${DIMENSION_VALUE} in (${holes})`,
    `  and rn > ${limit}`,
  ].join("\n");
}

/**
 * One column's query: the fence aggregated by `dimension`, its top `limit`
 * values by `metric`, plus the values already picked in that column. The
 * predicate binds its own args, so a reader's pick never becomes SQL text.
 *
 * @example
 * dimensionGridQuery({ block, dimension: "region", metric: "count(*)", limit: 10 });
 */
export function dimensionGridQuery({
  block,
  dimension,
  metric,
  limit,
  predicate,
  selected = [],
}: DimensionGridQueryInput): InterpolatedQuery {
  const top = clampLimit(limit);
  const column = identifier(dimension);
  const conditions = [
    `${column} is not null`,
    ...(predicate === undefined ? [] : [`(${predicate.sql})`]),
  ];
  const sql = [
    rankedSql(block.sql, column, metric, conditions.join(" and ")),
    `select ${DIMENSION_VALUE}, ${METRIC_VALUE}`,
    "from ranked",
    `where rn <= ${top}`,
    pinnedSql(selected, top),
    "order by metric_value desc",
  ]
    .filter((part) => part !== "")
    .join("\n");
  return {
    sql,
    params: [...block.params, ...(predicate?.params ?? []), ...selected],
    errors: [],
  };
}

/** How many dimensions auto-detection offers before the author has to name them. */
const DETECTED_DIMENSIONS = 5;

/**
 * The dimensions a grid shows: the authored list as written (an authored
 * name survives even when the rows lack it — its column then reports the
 * query's error), else the fence's text columns in result order, five at
 * most. Detection reads the rows because the browser has no catalog of a
 * fence, and it follows the same first-non-null-cell rule a table filter's
 * column list does.
 *
 * @example
 * dimensionGridColumns([{ region: "West", amount: 4 }]); // ["region"]
 * dimensionGridColumns([{ region: "West" }], ["channel"]); // ["channel"]
 */
export function dimensionGridColumns(
  rows: readonly Row[],
  authored?: readonly string[],
): readonly string[] {
  const named = (authored ?? []).filter(
    (column) => typeof column === "string" && column.trim() !== "",
  );
  if (named.length > 0) return [...new Set(named)];
  return filterableColumns(rows)
    .filter((column) => column.kind === "text")
    .map((column) => column.column)
    .slice(0, DETECTED_DIMENSIONS);
}

/** One value as a column draws it: the text a reader picks and its share of the column's top. */
export interface DimensionGridBar {
  readonly value: string;
  readonly metric: number;
  readonly share: number;
}

/** A measure the result cannot mean — null, NaN, text — reads as nothing measured. */
function measureOf(cell: unknown): number {
  const numeric = coerceNumeric(cell);
  if (numeric === null) return 0;
  const value = Number(numeric);
  return Number.isFinite(value) ? value : 0;
}

/** The text a cell offers as a pick; blank or absent text offers none. */
function valueText(cell: unknown): string | undefined {
  if (typeof cell !== "string" && typeof cell !== "number") return undefined;
  const text = String(cell);
  return text.trim() === "" ? undefined : text;
}

/**
 * One column's answered rows as bars: each value's measure and its share of
 * the column's own top value, so bars compare values within their dimension
 * and never across incomparable units. A column whose top measure is not
 * positive draws every bar at zero — a share of nothing has no length.
 *
 * @example
 * dimensionGridBars([{ dimension_value: "West", metric_value: 40 }]);
 * // [{ value: "West", metric: 40, share: 1 }]
 */
export function dimensionGridBars(
  rows: readonly Row[],
): readonly DimensionGridBar[] {
  const measured = rows.flatMap((row) => {
    const value = valueText(row[DIMENSION_VALUE]);
    return value === undefined
      ? []
      : [{ value, metric: measureOf(row[METRIC_VALUE]) }];
  });
  const top = Math.max(...measured.map((bar) => bar.metric), 0);
  return measured.map((bar) => ({
    ...bar,
    share: top > 0 ? Math.min(1, Math.max(0, bar.metric / top)) : 0,
  }));
}

/**
 * The page filter's chip text for a grid's value: one `Region is West, North`
 * per picked dimension, in the value's order — the voice the page bar
 * already speaks for a `<TableFilter>` condition. Empty when nothing is
 * picked, which is the state whose chip never renders.
 *
 * @example
 * describeDimensionGrid({ region: ["West"] }, formatTitle); // "Region is West"
 */
export function describeDimensionGrid(
  value: DimensionGridValue | undefined,
  titleOf: (dimension: string) => string,
): string {
  return Object.entries(value ?? {})
    .filter(([, picks]) => picks.length > 0)
    .map(([dimension, picks]) => `${titleOf(dimension)} is ${picks.join(", ")}`)
    .join("; ");
}
