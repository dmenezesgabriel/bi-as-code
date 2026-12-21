import { useCallback, useEffect, useMemo, type ReactElement } from "react";
import { LoadingStatus, Skeleton } from "../../../components/skeleton";
import type { Row } from "../../data/types";
import type { Filter } from "../../filters/filter";
import { usePageFilter } from "../../filters/use-page-filter";
import {
  useFilteredQueryColumns,
  type FilteredColumnRead,
} from "../../filters/use-filtered-query-rows";
import { useQueryResults } from "../../pages/query-registry";
import type { QueryResult } from "../../pages/types";
import { formatTitle } from "../table/format-title";
import { TableError } from "../table/states";
import { DimensionCut, type DimensionCutState } from "./dimension-cut";
import {
  describeDimensionGrid,
  deserializeDimensionGrid,
  dimensionGridBars,
  dimensionGridClauses,
  dimensionGridColumns,
  dimensionGridQuery,
  dimensionGridValueFor,
  EMPTY_DIMENSION_GRID,
  normalizeDimensionGrid,
  serializeDimensionGrid,
  toggleDimensionGridValue,
  clearDimensionGridValue,
  type DimensionGridValue,
} from "./dimension-grid-model";
import type { DimensionGridProps } from "./types";

/** The SQL aggregate a grid shows when the page names none. */
const DEFAULT_METRIC = "count(*)";

/** How many values a column lists when the page names no limit. */
const DEFAULT_LIMIT = 10;

/** The face a fence name no ```sql block on the page declares renders. */
const NO_FENCE = "no sql fence on this page declares this name";

/** Skeleton rows one empty column shows while its aggregate runs. */
const LOADING_ROWS = 4;

const NO_ROWS: readonly Row[] = [];

/** One column of the ready grid: what it draws, and what is picked in it. */
interface DimensionGridColumn {
  readonly dimension: string;
  readonly state: DimensionCutState;
  readonly picked: readonly string[];
}

/** What every face of the grid knows: the filter, its dimensions and the picks. */
interface GridScope {
  readonly filter: Filter<DimensionGridValue> | undefined;
  readonly dimensions: readonly string[];
  readonly reads: ReadonlyMap<string, FilteredColumnRead>;
  readonly toggle: (dimension: string, pick: string) => void;
  readonly clear: (dimension: string) => void;
}

/** The one face the grid shows: nothing, a failure, its skeletons, or its columns. */
type GridFace =
  | { readonly kind: "gone" }
  | { readonly kind: "error"; readonly name: string; readonly message: string }
  | { readonly kind: "loading"; readonly dimensions: readonly string[] }
  | { readonly kind: "empty" }
  | {
      readonly kind: "ready";
      readonly columns: readonly DimensionGridColumn[];
    };

/**
 * The `<DimensionGrid>` MDX widget — one column per dimension of a fence,
 * each listing that dimension's top values with their measure and a bar
 * scaled to the column's top, where a pick narrows the page, the other
 * columns and every widget listing `id` in `filters`. The picks persist as
 * one JSON URL param.
 *
 * @example
 * <DimensionGrid id="lines" data="order_lines" metric="sum(amount)" fmt="usd" />
 */
export function DimensionGrid(props: DimensionGridProps): ReactElement {
  const scope = useGridScope(props);
  const result = useQueryResults()[props.data];
  const face = gridFace(props.data, result, scope);
  return (
    <div data-dimension-grid>
      <GridHeading title={props.title} subtitle={props.subtitle} />
      <GridBody face={face} fmt={props.fmt} scope={scope} />
    </div>
  );
}

/**
 * The text above the grid — the same plain-text title/subtitle a chart
 * carries, never a heading element: the page's table of contents collects
 * h2/h3, and a widget's title must not duplicate an outline entry.
 */
function GridHeading({
  title,
  subtitle,
}: {
  readonly title?: string;
  readonly subtitle?: string;
}): ReactElement | null {
  if (title === undefined && subtitle === undefined) return null;
  return (
    <div className="mb-2 text-sm break-words">
      {title !== undefined && (
        <div className="font-semibold text-foreground">{title}</div>
      )}
      {subtitle !== undefined && (
        <div className="text-muted-foreground">{subtitle}</div>
      )}
    </div>
  );
}

/** The face's markup: the columns side by side, or the state standing in for them. */
function GridBody({
  face,
  fmt,
  scope,
}: {
  readonly face: GridFace;
  readonly fmt?: string;
  readonly scope: GridScope;
}): ReactElement | null {
  if (face.kind === "gone") return null;
  if (face.kind === "error") {
    return <TableError name={face.name} message={face.message} />;
  }
  if (face.kind === "empty") {
    return (
      <p className="text-sm text-muted-foreground">
        No dimensions detected — the fence's rows offer no text column, and the
        page names none.
      </p>
    );
  }
  if (face.kind === "loading")
    return <GridSkeleton dimensions={face.dimensions} />;
  return <GridColumns columns={face.columns} fmt={fmt} scope={scope} />;
}

/** The ready grid: its columns scroll sideways together on a narrow screen. */
function GridColumns({
  columns,
  fmt,
  scope,
}: {
  readonly columns: readonly DimensionGridColumn[];
  readonly fmt?: string;
  readonly scope: GridScope;
}): ReactElement {
  return (
    <div className="flex flex-nowrap gap-4 overflow-x-auto sm:flex-wrap">
      {columns.map((column) => (
        <DimensionCut
          key={column.dimension}
          dimension={column.dimension}
          state={column.state}
          picked={column.picked}
          fmt={fmt}
          onToggle={scope.toggle}
          onClear={scope.clear}
        />
      ))}
    </div>
  );
}

/** One skeleton column per named dimension, one generic block otherwise. */
function GridSkeleton({
  dimensions,
}: {
  readonly dimensions: readonly string[];
}): ReactElement {
  const columns = dimensions.length === 0 ? [undefined] : dimensions;
  return (
    <LoadingStatus className="flex gap-4">
      {columns.map((dimension) => (
        <div key={dimension ?? "grid"} className="w-44 shrink-0 sm:w-1/5">
          <div className="border-b border-border pb-1 text-xs font-medium text-muted-foreground">
            {dimension === undefined ? "Loading" : formatTitle(dimension)}
          </div>
          {Array.from({ length: LOADING_ROWS }, (_, index) => (
            <Skeleton key={index} className="my-1.5 h-3.5" />
          ))}
        </div>
      ))}
    </LoadingStatus>
  );
}

/** The single decision between the grid's faces, from the fence's result and the picks. */
function gridFace(
  data: string,
  result: QueryResult | undefined,
  scope: GridScope,
): GridFace {
  if (scope.filter === undefined) return { kind: "gone" };
  if (result === undefined) {
    return { kind: "error", name: data, message: NO_FENCE };
  }
  if (result.status === "error") {
    return { kind: "error", name: data, message: result.message };
  }
  if (result.status === "loading") {
    return { kind: "loading", dimensions: scope.dimensions };
  }
  if (scope.dimensions.length === 0) return { kind: "empty" };
  return {
    kind: "ready",
    columns: scope.dimensions.map((dimension) => ({
      dimension,
      picked: dimensionGridValueFor(scope.filter?.value, dimension),
      state: columnState(scope.reads.get(dimension)),
    })),
  };
}

/** One column's answered state, as its cut draws it. */
function columnState(read: FilteredColumnRead | undefined): DimensionCutState {
  if (read === undefined || read.result === undefined)
    return { kind: "loading" };
  if (read.result.status === "error") {
    return { kind: "error", message: read.result.message };
  }
  if (read.result.status === "loading") return { kind: "loading" };
  return { kind: "values", bars: dimensionGridBars(read.result.rows) };
}

/**
 * Everything the grid reads: its page filter (one clause per picked
 * dimension), the dimensions its fence offers, one shaped query client per
 * dimension, and the two writes a reader makes.
 */
function useGridScope(props: DimensionGridProps): GridScope {
  const filter = useGridFilter(props);
  const dimensions = useGridDimensions(props, filter);
  const reads = useFilteredQueryColumns<DimensionGridValue>(
    props.data,
    props.filters,
    filter,
    dimensions,
    (block, dimension, predicate, value) =>
      dimensionGridQuery({
        block,
        dimension,
        metric: props.metric ?? DEFAULT_METRIC,
        limit: props.limit ?? DEFAULT_LIMIT,
        predicate,
        selected: dimensionGridValueFor(value, dimension),
      }),
  );
  return {
    filter,
    dimensions,
    reads,
    toggle: useGridToggle(filter, props.multiple ?? true),
    clear: useGridClear(filter),
  };
}

/** The grid's page filter: one JSON value, one clause per picked dimension. */
function useGridFilter(
  props: DimensionGridProps,
): Filter<DimensionGridValue> | undefined {
  return usePageFilter<DimensionGridValue>(
    props.id,
    {
      serialize: serializeDimensionGrid,
      deserialize: (raw) =>
        deserializeDimensionGrid(raw) ?? EMPTY_DIMENSION_GRID,
      clauses: (value, context) => dimensionGridClauses(value, context),
    },
    {
      title: props.title,
      format: (value) => describeDimensionGrid(value, formatTitle),
    },
  );
}

/**
 * The dimensions the grid offers: the authored list, else the fence's text
 * columns. A pick the detected dimensions do not hold is dropped once the
 * rows are known — never before, or a cold load would erase a filter it
 * has simply not read yet.
 */
function useGridDimensions(
  props: DimensionGridProps,
  filter: Filter<DimensionGridValue> | undefined,
): readonly string[] {
  const result = useQueryResults()[props.data];
  const rows = result?.status === "success" ? result.rows : NO_ROWS;
  const dimensions = useMemo(
    () => dimensionGridColumns(rows, props.dimensions),
    [rows, props.dimensions],
  );
  useEffect(() => {
    if (!filter || result?.status !== "success" || rows.length === 0) return;
    const held = filter.value;
    const normalized = normalizeDimensionGrid(held, dimensions);
    if (serializeDimensionGrid(normalized) === serializeDimensionGrid(held))
      return;
    filter.normalize(normalized);
  }, [filter, result?.status, rows.length, dimensions]);
  return dimensions;
}

/** A click on a value: toggle it in its column, replace it in a single-pick grid. */
function useGridToggle(
  filter: Filter<DimensionGridValue> | undefined,
  multiple: boolean,
): (dimension: string, pick: string) => void {
  return useCallback(
    (dimension, pick) => {
      if (!filter) return;
      filter.value = toggleDimensionGridValue(
        filter.value,
        dimension,
        pick,
        multiple,
      );
    },
    [filter, multiple],
  );
}

/** A click on a column's Clear: drop that column's picks, and the param with the last one. */
function useGridClear(
  filter: Filter<DimensionGridValue> | undefined,
): (dimension: string) => void {
  return useCallback(
    (dimension) => {
      if (!filter) return;
      filter.value = clearDimensionGridValue(filter.value, dimension);
    },
    [filter],
  );
}
