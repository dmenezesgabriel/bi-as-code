import { useMemo } from "react";
import { useQueryResults } from "../../pages/query-registry";
import type { QueryResult } from "../../pages/types";
import type { Row } from "../../data/types";
import type {
  ChartReferenceAreaSpec,
  ChartReferenceLineSpec,
  ChartReferencePointSpec,
  ChartReferenceSpec,
} from "./types";

/** The most annotations one source fence may contribute. */
export const MAX_REFERENCES_PER_FENCE = 100;

/** What a chart tag authored: resolved specs, or the collector's misuse. */
export type AuthoredReferences =
  readonly ChartReferenceSpec[] | Error | undefined;

/** What a chart's reference marks resolved to for this render. */
export interface ResolvedReferences {
  /** The marks to draw — static specs plus one per source row, in author order. */
  readonly references: readonly ChartReferenceSpec[];
  /** A misuse the chart reports in its alert face instead of drawing. */
  readonly error?: Error;
  /** A source fence is still running; the marks it contributes arrive later. */
  readonly pending: boolean;
}

/**
 * Resolves a chart's reference specs against the page registry: a spec with a
 * `source` reads its coordinate columns off that fence's rows (one mark per
 * row, at most 100), while a spec without one passes through untouched. The
 * fence is one the page already runs, so a reference never starts a query of
 * its own; a misspelt fence or column comes back as an `Error` the chart
 * renders in place of its plot.
 *
 * @example
 * resolveReferences([{ kind: "line", source: "targets", y: "target" }], registry)
 * // { references: [{ kind: "line", y: 1200 }], pending: false }
 */
export function resolveReferences(
  references: AuthoredReferences,
  results: Readonly<Record<string, QueryResult>>,
): ResolvedReferences {
  if (references === undefined) return { references: [], pending: false };
  if (references instanceof Error) {
    return { references: [], error: references, pending: false };
  }
  const resolved: ChartReferenceSpec[] = [];
  let pending = false;
  for (const spec of references) {
    if (spec.source === undefined) {
      resolved.push(spec);
      continue;
    }
    const outcome = resolveSource(spec, results[spec.source]);
    if (outcome.error !== undefined) {
      return { references: [], error: outcome.error, pending: false };
    }
    pending = pending || outcome.pending;
    resolved.push(...outcome.references);
  }
  return { references: resolved, pending };
}

/** One source fence's contribution: its rows resolved, still loading, or failing. */
function resolveSource(
  spec: ChartReferenceSpec,
  result: QueryResult | undefined,
): {
  references: readonly ChartReferenceSpec[];
  error?: Error;
  pending: boolean;
} {
  if (result === undefined) {
    return {
      references: [],
      pending: false,
      error: missingFence(spec.source!),
    };
  }
  if (result.status === "loading") return { references: [], pending: true };
  if (result.status === "error") {
    return {
      references: [],
      pending: false,
      error: new Error(`data="${spec.source}": ${result.message}`),
    };
  }
  const rows = result.rows.slice(0, MAX_REFERENCES_PER_FENCE);
  const resolved = rows.map((row) => resolveRow(spec, row));
  const failure = resolved.find((one): one is Error => one instanceof Error);
  if (failure !== undefined)
    return { references: [], pending: false, error: failure };
  return {
    references: resolved.filter(
      (one): one is ChartReferenceSpec => !(one instanceof Error),
    ),
    pending: false,
  };
}

function missingFence(source: string): Error {
  return new Error(
    `data="${source}": no sql fence on this page declares this name`,
  );
}

/**
 * The resolution half of `useChartReferences`: the hook's behaviour is this
 * function over the registry's current results, kept separate so it is
 * testable without a provider. Callers use the hook.
 */
export function useChartReferences(
  references: AuthoredReferences,
): ResolvedReferences {
  const results = useQueryResults();
  // The specs array is rebuilt on every render by the chart component; keying
  // the memo on its content (and on the registry's own results object) keeps
  // the resolved list — and so the painted option — stable between renders.
  const key = referencesKey(references);
  /* eslint-disable react-doctor/exhaustive-deps -- the key is the content of
     `references`; a fresh array with the same content must not repaint. */
  return useMemo(() => resolveReferences(references, results), [key, results]);
  /* eslint-enable react-doctor/exhaustive-deps */
}

function referencesKey(references: AuthoredReferences): string {
  if (references instanceof Error) return `error:${references.message}`;
  return JSON.stringify(references ?? null);
}

/** One row resolved against one authored spec, or the column mistake it names. */
function resolveRow(
  spec: ChartReferenceSpec,
  row: Row,
): ChartReferenceSpec | Error {
  const source = spec.source as string;
  if (spec.kind === "line") return resolveLine(spec, row, source);
  if (spec.kind === "area") return resolveArea(spec, row, source);
  return resolvePoint(spec, row, source);
}

function resolveLine(
  spec: ChartReferenceLineSpec,
  row: Row,
  source: string,
): ChartReferenceSpec | Error {
  const x = column(row, spec.x, "x", source);
  const y = column(row, spec.y, "y", source);
  const x1 = column(row, spec.x1, "x1", source);
  const y1 = column(row, spec.y1, "y1", source);
  const x2 = column(row, spec.x2, "x2", source);
  const y2 = column(row, spec.y2, "y2", source);
  const label = column(row, spec.label, "label", source);
  const first = firstError([x, y, x1, y1, x2, y2, label]);
  if (first !== undefined) return first;
  return compact({
    kind: "line",
    x: valueOf(x),
    y: valueOf(y),
    x1: valueOf(x1),
    y1: valueOf(y1),
    x2: valueOf(x2),
    y2: valueOf(y2),
    label: textOf(label),
    fmt: spec.fmt,
    color: spec.color,
    style: spec.style,
    axis: spec.axis,
    hideValue: spec.hideValue,
  });
}

function resolveArea(
  spec: ChartReferenceAreaSpec,
  row: Row,
  source: string,
): ChartReferenceSpec | Error {
  const xMin = column(row, spec.xMin, "xMin", source);
  const xMax = column(row, spec.xMax, "xMax", source);
  const yMin = column(row, spec.yMin, "yMin", source);
  const yMax = column(row, spec.yMax, "yMax", source);
  const label = column(row, spec.label, "label", source);
  const first = firstError([xMin, xMax, yMin, yMax, label]);
  if (first !== undefined) return first;
  return compact({
    kind: "area",
    xMin: valueOf(xMin),
    xMax: valueOf(xMax),
    yMin: valueOf(yMin),
    yMax: valueOf(yMax),
    label: textOf(label),
    color: spec.color,
  });
}

function resolvePoint(
  spec: ChartReferencePointSpec,
  row: Row,
  source: string,
): ChartReferenceSpec | Error {
  const x = column(row, spec.x, "x", source);
  const y = column(row, spec.y, "y", source);
  const label = column(row, spec.label, "label", source);
  const first = firstError([x, y, label]);
  if (first !== undefined) return first;
  return compact({
    kind: "point",
    x: valueOf(x),
    y: valueOf(y),
    label: textOf(label),
    color: spec.color,
  });
}

/** A cell box: the resolved value, or the error naming why it is not one. */
type Cell = { readonly value: unknown } | { readonly error: Error };

/**
 * One authored prop read as a column: a literal is a mistake once the spec
 * names a source fence, and a column the row lacks is named with the row's
 * own columns so a typo fixes itself.
 */
function column(
  row: Row,
  authored: unknown,
  field: string,
  source: string,
): Cell | undefined {
  if (authored === undefined || authored === null) return undefined;
  if (typeof authored !== "string") {
    return {
      error: new Error(
        `data="${source}": ${field} must name a column of its rows, expected a string, got ${String(authored)}`,
      ),
    };
  }
  if (!Object.prototype.hasOwnProperty.call(row, authored)) {
    return {
      error: new Error(
        `data="${source}": no column "${authored}" in its rows, expected one of ${Object.keys(row).join(", ")}`,
      ),
    };
  }
  return { value: row[authored] };
}

function firstError(cells: readonly (Cell | undefined)[]): Error | undefined {
  for (const cell of cells) {
    if (cell !== undefined && "error" in cell) return cell.error;
  }
  return undefined;
}

function valueOf(cell: Cell | undefined): unknown {
  return cell !== undefined && "value" in cell ? cell.value : undefined;
}

/** A resolved label cell as the text a mark prints. */
function textOf(cell: Cell | undefined): string | undefined {
  const value = valueOf(cell);
  if (value === undefined || value === null) return undefined;
  return String(value);
}

/** Drops the props a row left unset, so a resolved spec carries only its values. */
function compact<T extends object>(spec: T): T {
  return Object.fromEntries(
    Object.entries(spec).filter(([, value]) => value !== undefined),
  ) as T;
}
