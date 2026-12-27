import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useQueryResults, useQuerySource } from "../pages/query-registry";
import { runBlock, type RegistrationOutcome } from "../pages/run-block";
import type { InterpolatedQuery } from "../pages/interpolate";
import type { QueryResult } from "../pages/types";
import type { DuckDbService } from "../data/data-service";
import { useOptionalDuckDb } from "../data/runtime";
import type { FilterIds } from "./filter-ids";
import { toFilterIds } from "./filter-ids";
import type { Filter } from "./filter";
import type { Filters } from "./filters";
import { composeAnd } from "../crossfilter/clause";
import type { Selection } from "../crossfilter/selection";
import type {
  FilterPredicate,
  QueryClient,
  QueryShape,
} from "../crossfilter/types";
import { usePageFilters } from "./page-filters-context";

/** Id-list key separator — NUL cannot appear in a filter id or a column name. */
const IDS_SEPARATOR = "\u0000";
const LOADING: QueryResult = { status: "loading" };
const KEEP_ALL: FilterPredicate = { sql: "true", params: [] };

/** What a filtered consumer reads: see `useFilteredQueryClient`. */
interface FilteredQueryRead {
  result: QueryResult | undefined;
  settled: QueryResult | undefined;
  pending: boolean;
  client: QueryClient;
  filtered: boolean;
}

const idsFromKey = (key: string): string[] =>
  key ? key.split(IDS_SEPARATOR) : [];

/** The page state a filtered read starts from. */
interface PageRead {
  readonly registryResult: QueryResult | undefined;
  readonly block: InterpolatedQuery | undefined;
  readonly registered: Promise<RegistrationOutcome> | null;
  readonly pageFilters: Filters | undefined;
  readonly db: DuckDbService | null;
  /** True when only an aggregate chart reads the block, so the registry skips it. */
  readonly aggregateOnly: boolean;
}

/**
 * What every filtered read is built from: the registry's own result for
 * `name`, the fence's interpolated SQL, the page's filters, and the runtime
 * and table registration a filtered query waits for.
 *
 * @example
 * const { block, pageFilters } = usePageRead("orders");
 */
function usePageRead(name: string): PageRead {
  const { interpolated, registered, aggregateOnly } = useQuerySource();
  return {
    registryResult: useQueryResults()[name],
    block: interpolated[name],
    registered,
    pageFilters: usePageFilters(),
    db: useOptionalDuckDb(),
    aggregateOnly: aggregateOnly.has(name),
  };
}

/** The page state a filtered consumer's own query needs, once it can run. */
interface QueryableFence {
  readonly pageFilters: Filters;
  readonly block: InterpolatedQuery;
  readonly registered: Promise<RegistrationOutcome>;
  readonly db: DuckDbService;
}

/**
 * The page state a filtered consumer's own query waits for — the page's
 * filters, a fence whose `{{…}}` tokens all resolved, the runtime and the
 * table registration — or `undefined` while any of them is missing.
 */
function queryableFence(
  pageFilters: Filters | undefined,
  block: InterpolatedQuery | undefined,
  registered: Promise<RegistrationOutcome> | null,
  db: DuckDbService | null,
): QueryableFence | undefined {
  if (!pageFilters || !block || block.errors.length > 0) return undefined;
  if (!registered || !db) return undefined;
  return { pageFilters, block, registered, db };
}

const wrappedQuery: QueryShape = (block, predicate) => {
  return {
    sql: `select * from (${block.sql}) where ${predicate.sql}`,
    params: [...block.params, ...predicate.params],
    errors: [],
  };
};

/** One cleanup unsubscribing `listener` from every selection. */
function subscribeAll(
  selections: readonly Selection[],
  listener: () => void,
): () => void {
  const unsubs = selections.map((selection) => selection.subscribe(listener));
  return () => {
    for (const unsub of unsubs) unsub();
  };
}

/**
 * The filtered read side of the query registry, bridged to the page's
 * cross-filter coordinator (ADR-0004): `name` is a ```sql fence on the
 * page, `filters` the page filters the widget declares — a lone id
 * (`filters="region"`) or a list (`filters={["region", "channel"]}`).
 * The hook's `QueryClient` connects to each declared filter's `Selection`;
 * every publish re-queries the wrapped block (`select * from
 * (<interpolated>) where <preds>` — predicates bind `?` args, never
 * text-interpolated (ADR-0005)) — a publish arriving mid-query waits for it
 * and only the latest one runs — and a clause
 * that names this client skips it. `owner` is the publishing input's own
 * filter id: the options/bounds query of `<Dropdown id="region" …
 * filters={["region"]}>` registers so its own pick never narrows its own
 * options (mosaic's `menu.filterBy = $cross`). When the composed predicate
 * is empty — nothing published, or everything skipped — the registry's
 * unfiltered result is reused instead of issuing a second identical query.
 * Outside a `FiltersProvider` the hook degrades to the unfiltered result.
 *
 * @example
 * const result = useFilteredQueryRows(data, ["region"]);
 * const options = useFilteredQueryRows(data, filters, id); // input's own query
 */
export function useFilteredQueryRows(
  name: string,
  filters: FilterIds | undefined,
  owner?: string,
): QueryResult | undefined {
  return useFilteredQueryClient(name, filters, owner).result;
}

/**
 * The filtered read plus the `QueryClient` the coordinator connects: the
 * consumption client a widget needs when it also publishes clauses — its
 * clauses stamp `clients: {client}` so cross-filtering skips the publisher.
 * Widgets that only read use `useFilteredQueryRows`, the same hook without
 * the client. `shape` replaces the plain wrap for coordinator re-queries
 * (read through a ref: a fresh closure per render never reconnects), and
 * `filtered` says which rows came back — the shaped re-query's (`true`) or
 * the registry's unfiltered fence rows (`false`). `result` reads `loading`
 * while a re-query is in flight; `settled` is the last result that landed
 * and `pending` says a newer one is on its way — kept apart because the
 * coordinator delivers a queued publish in the task the previous query
 * settles in, so a result and the next `queryPending` render together and a
 * single state would lose the result to `loading`.
 *
 * @example
 * const { result, client } = useFilteredQueryClient(data, filters);
 * const { result, filtered } = useFilteredQueryClient(data, filters, undefined, binCounts);
 * selection(field).update(clausePoint(field, x, { source, clients: new Set([client]) }));
 */
export function useFilteredQueryClient(
  name: string,
  filters: FilterIds | undefined,
  owner?: string,
  shape: QueryShape = wrappedQuery,
): FilteredQueryRead {
  const { registryResult, block, registered, pageFilters, db, aggregateOnly } =
    usePageRead(name);
  const { activate } = useQuerySource();
  const idsKey = toFilterIds(filters).join(IDS_SEPARATOR);
  // A publish that skips this client or clears its last clause never reaches
  // a client callback, so the selections themselves force the re-render that
  // re-evaluates the registry-vs-filtered choice.
  const [, forceRender] = useReducer((count: number) => count + 1, 0);
  const [filteredResult, setFilteredResult] = useState<QueryResult>(LOADING);
  const [pending, setPending] = useState(false);
  const [baseResult, setBaseResult] = useState<QueryResult>(LOADING);
  const baseBlock = useRef<InterpolatedQuery | null>(null);
  const baseDoneKey = useRef<string | null>(null);
  const baseInFlightKey = useRef<string | null>(null);

  const blockRef = useRef(block);
  const shapeRef = useRef(shape);
  useEffect(() => {
    blockRef.current = block;
    shapeRef.current = shape;
  });
  const clientRef = useRef<QueryClient | undefined>(undefined);
  clientRef.current ??= {
    query: (predicate) => {
      const current = blockRef.current;
      if (!current || current.errors.length > 0 || !predicate) return undefined;
      return shapeRef.current(current, predicate);
    },
    queryPending: () => setPending(true),
    queryResult: (rows) => {
      setFilteredResult({ status: "success", rows: [...rows] });
      setPending(false);
    },
    queryError: (message) => {
      setFilteredResult({ status: "error", message });
      setPending(false);
    },
  };
  const client = clientRef.current;

  // `selection(id)` ensure-creates during render — the same "ensure exists"
  // rule the registry snapshot relied on — so a URL-seeded clause composes
  // into the first paint's predicate and never flashes unfiltered rows.
  const selections = pageFilters
    ? idsFromKey(idsKey).map((id) => pageFilters.selection(id))
    : [];
  const predicate = pageFilters
    ? composeAnd(
        selections
          .map((selection) => selection.predicate(client))
          .filter((p): p is FilterPredicate => p !== undefined),
      )
    : undefined;
  const predicateKey = predicate
    ? JSON.stringify([predicate.sql, predicate.params])
    : "";

  // Subscribe to every declared selection even before live DuckDB exists: a
  // snapshot page has no registration gate yet, and a cross-filter publish
  // must re-render this consumer so its predicate appears and activates live.
  useEffect(() => {
    if (!pageFilters) return;
    const watched = idsFromKey(idsKey).map((id) => pageFilters.selection(id));
    return subscribeAll(watched, forceRender);
  }, [pageFilters, idsKey]);

  // A build-time snapshot answers the unfiltered view; the first narrowing
  // predicate needs live DuckDB, so request it before the query can run.
  useEffect(() => {
    if (predicateKey !== "") activate();
  }, [predicateKey, activate]);

  useEffect(() => {
    const live = queryableFence(pageFilters, block, registered, db);
    if (!live) return;
    const selections = idsFromKey(idsKey).map((id) =>
      live.pageFilters.selection(id),
    );
    // Register before connect: the owner client lands in every clause's live
    // skip set first, so a URL-seeded own clause is skipped on connect.
    const unregister = owner
      ? live.pageFilters.ensure(owner).registerClient(client)
      : undefined;
    live.pageFilters.coordinator.connect(client, selections, (query, signal) =>
      runBlock(live.db, live.registered, name, query, signal),
    );
    // registerClient mutates clauses' live skip sets without a publish, and
    // connect may early-return on a fully skipped predicate — no callback
    // fires either way, so re-render here to settle the registry fallback.
    forceRender();
    return () => {
      unregister?.();
      live.pageFilters.coordinator.disconnect(client);
    };
  }, [pageFilters, idsKey, block, name, registered, db, owner, client]);

  // An aggregate-only block's unfiltered rows are SQL bin counts, not the
  // fence's raw rows: run its shaped query once when no filter narrows.
  useEffect(() => {
    if (aggregateOnly) activate();
  }, [aggregateOnly, activate]);
  useEffect(() => {
    if (!aggregateOnly || predicateKey !== "") return;
    if (!block) return;
    baseBlock.current = block;
    if (block.errors.length > 0) {
      setBaseResult({ status: "error", message: block.errors.join("; ") });
      return;
    }
    if (!registered || !db) return;
    const query = shapeRef.current(block, KEEP_ALL);
    if (!query) return;
    const key = JSON.stringify(
      [query.sql, query.params],
      (_key, value: unknown) =>
        typeof value === "bigint" ? `${value}n` : value,
    );
    if (baseDoneKey.current === key || baseInFlightKey.current === key) return;
    baseInFlightKey.current = key;
    setBaseResult(LOADING);
    const control = new AbortController();
    void runBlock(db, registered, name, query, control.signal).then(
      (result) => {
        if (control.signal.aborted) return;
        baseInFlightKey.current = null;
        baseDoneKey.current = key;
        setBaseResult(result);
      },
    );
    return () => {
      control.abort();
      if (baseInFlightKey.current === key) baseInFlightKey.current = null;
    };
  }, [aggregateOnly, predicateKey, block, registered, db, name]);

  const unfiltered = aggregateOnly
    ? aggregateBaseRead(baseResult, baseBlock.current === block, client)
    : unfilteredRead(registryResult, client);
  if (!pageFilters || !block || block.errors.length > 0) return unfiltered;
  // React's "adjust state while rendering" pattern: once no clause narrows,
  // the filtered result is forgotten, so a later clause never resurfaces
  // rows an earlier one narrowed to while it re-queries.
  if (!predicate && filteredResult !== LOADING) setFilteredResult(LOADING);
  if (!predicate) return unfiltered;
  if (!aggregateOnly && registryResult === undefined) return unfiltered;
  return {
    result: pending ? LOADING : filteredResult,
    settled: filteredResult,
    pending,
    client,
    filtered: true,
  };
}

/** The registry's own result — never pending: the coordinator never ran it. */
function unfilteredRead(
  result: QueryResult | undefined,
  client: QueryClient,
): FilteredQueryRead {
  return { result, settled: result, pending: false, client, filtered: false };
}

/** SQL-binned rows are the shaped result, so they project through `aggregate.model`. */
function aggregateBaseRead(
  result: QueryResult,
  matchesBlock: boolean,
  client: QueryClient,
): FilteredQueryRead {
  const settled = matchesBlock ? result : LOADING;
  return { result: settled, settled, pending: false, client, filtered: true };
}

/** One column's read: its query's last landed result, `loading` until one lands. */
export interface FilteredColumnRead {
  readonly result: QueryResult | undefined;
  readonly pending: boolean;
}

/**
 * How a keyed consumer turns one column's fence and the composed predicate
 * into that column's query. `predicate` is `undefined` when no clause
 * narrows the column, which the query must still answer; `value` is the
 * owner filter's value as it stands when the query runs, so a query built by
 * a publish already holds the picks that publish made.
 */
export type ColumnQuery<Value> = (
  block: InterpolatedQuery,
  column: string,
  predicate: FilterPredicate | undefined,
  value: Value | undefined,
) => InterpolatedQuery;

/** A column's read so far; a column with no entry yet is loading. */
interface ColumnState {
  readonly result: QueryResult;
  readonly pending: boolean;
}

const UNASKED: ColumnState = { result: LOADING, pending: false };
const NO_COLUMNS: ReadonlyMap<string, ColumnState> = new Map();

type ColumnAction =
  | { readonly kind: "pending"; readonly column: string }
  | {
      readonly kind: "result";
      readonly column: string;
      readonly result: QueryResult;
    };

/**
 * One column's next state: a pending query keeps the result it will replace,
 * so a re-query never blanks the rows a reader is looking at.
 */
function nextColumnStates(
  states: ReadonlyMap<string, ColumnState>,
  action: ColumnAction,
): ReadonlyMap<string, ColumnState> {
  const held = states.get(action.column) ?? UNASKED;
  const next = new Map(states);
  next.set(
    action.column,
    action.kind === "pending"
      ? { result: held.result, pending: true }
      : { result: action.result, pending: false },
  );
  return next;
}

/**
 * A column's read while the hook cannot query: the fence's failure, named,
 * or nothing at all — the fence's own rows are not a column's answer, so
 * they never stand in for one.
 */
function unavailableRead(fence: QueryResult | undefined): FilteredColumnRead {
  return {
    result: fence?.status === "error" ? fence : undefined,
    pending: false,
  };
}

/**
 * One shaped query client per column of a single filter's value, each
 * skipping the clause its own column published — a dimension grid's
 * columns. `filter` owns the value the columns read: its clauses are the
 * picks, and each column's client is registered under its own column so the
 * clause for that column never narrows the column itself. `queryFor` builds
 * each column's query from the fence, the column, the other columns'
 * composed predicate and the filter's value at query time. The filter's own
 * selection is always consumed beside the `filters` ids, so the columns see
 * each other's picks without the author listing the grid's id.
 *
 * @example
 * const filter = usePageFilter<DimensionGridValue>("grid", dimensionGridFilterOptions);
 * const columns = useFilteredQueryColumns("orders", ["region"], filter, dimensions,
 *   (block, dimension, predicate, value) =>
 *     dimensionGridQuery({ block, dimension, metric, predicate, selected: dimensionGridValueFor(value, dimension) }));
 * columns.get("region")?.result;
 */
export function useFilteredQueryColumns<Value>(
  name: string,
  filters: FilterIds | undefined,
  filter: Filter<Value> | undefined,
  columns: readonly string[],
  queryFor: ColumnQuery<Value>,
): ReadonlyMap<string, FilteredColumnRead> {
  const { registryResult, block, registered, pageFilters, db } =
    usePageRead(name);
  const { activate } = useQuerySource();
  // Every column runs a shaped query even unfiltered, so a snapshot page
  // needs the live engine as soon as a grid or column consumer mounts.
  useEffect(() => activate(), [activate]);
  const idsKey = toFilterIds(filters).join(IDS_SEPARATOR);
  const columnsKey = columns.join(IDS_SEPARATOR);
  const [states, dispatch] = useReducer(nextColumnStates, NO_COLUMNS);

  const blockRef = useRef(block);
  const queryForRef = useRef(queryFor);
  const filterRef = useRef(filter);
  useEffect(() => {
    blockRef.current = block;
    queryForRef.current = queryFor;
    filterRef.current = filter;
  });
  const clientsRef = useRef(new Map<string, QueryClient>());
  const clientFor = useCallback(
    (column: string): QueryClient => {
      const cached = clientsRef.current.get(column);
      if (cached) return cached;
      const created: QueryClient = {
        readsPageState: true,
        query: (predicate) => {
          const current = blockRef.current;
          if (!current || current.errors.length > 0) return undefined;
          // The value is read here, not from a render: a publish re-queries
          // before the render that would carry its picks reaches a closure.
          return queryForRef.current(
            current,
            column,
            predicate,
            filterRef.current?.value,
          );
        },
        queryPending: () => dispatch({ kind: "pending", column }),
        queryResult: (rows) =>
          dispatch({
            kind: "result",
            column,
            result: { status: "success", rows: [...rows] },
          }),
        queryError: (message) =>
          dispatch({
            kind: "result",
            column,
            result: { status: "error", message },
          }),
      };
      clientsRef.current.set(column, created);
      return created;
    },
    [dispatch],
  );

  useEffect(() => {
    const live = queryableFence(pageFilters, block, registered, db);
    if (!live || !filter) return;
    // The filter's own selection holds the grid's clauses; a `filters` id that
    // names the grid again resolves to the same selection, so dedupe by
    // identity before composing one predicate from it twice.
    const selections = [
      ...new Set([
        filter.selection,
        ...idsFromKey(idsKey).map((id) => live.pageFilters.selection(id)),
      ]),
    ];
    const liveColumns = idsFromKey(columnsKey);
    const run = (query: InterpolatedQuery, signal: AbortSignal) =>
      runBlock(live.db, live.registered, name, query, signal);
    const releases = liveColumns.map((column) => {
      const client = clientFor(column);
      // Register before connect: the column's own clause lands in its live
      // skip set first, so a URL-seeded pick never narrows its own column.
      const release = filter.registerClient(client, column);
      live.pageFilters.coordinator.connect(client, selections, run);
      return release;
    });
    return () => {
      for (const column of liveColumns)
        live.pageFilters.coordinator.disconnect(clientFor(column));
      for (const release of releases) release();
    };
  }, [
    pageFilters,
    filter,
    idsKey,
    columnsKey,
    block,
    name,
    registered,
    db,
    clientFor,
  ]);

  const unavailable =
    !pageFilters || !filter || !block || block.errors.length > 0;
  const reads = new Map<string, FilteredColumnRead>();
  for (const column of columns) {
    if (unavailable) {
      reads.set(column, unavailableRead(registryResult));
      continue;
    }
    const held = states.get(column) ?? UNASKED;
    reads.set(column, { result: held.result, pending: held.pending });
  }
  return reads;
}
