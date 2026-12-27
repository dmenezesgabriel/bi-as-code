import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { PageQuerySnapshots } from "@contract/query-snapshots";
import type { DuckDbService } from "../data/data-service";
import { useDuckDb } from "../data/runtime";
import {
  interpolateQuery,
  type InterpolatedQuery,
  type InterpolationContext,
} from "./interpolate";
import { runBlock, type RegistrationOutcome } from "./run-block";
import {
  initialResults,
  queryKey,
  seedSnapshotRuns,
  snapshotsMatchBlocks,
} from "./query-snapshot-state";
import type {
  DataUpdateSubscription,
  QueryResult,
  SqlBlock,
  SqlTableMap,
  TranslationMap,
} from "./types";

/**
 * name → latest `QueryResult`. A name is present from mount (seeded
 * `loading`), so consumers distinguish "a named ` ```sql ` block, still
 * running" from "not a query" by key presence alone. Pages without a
 * provider see the empty default — every block resolves to code-only.
 */
const QueryResultsContext = createContext<
  Readonly<Record<string, QueryResult>>
>({});

/**
 * The registry's read side: fence components look their block's name up in
 * the returned map. Outside a `QueryRegistryProvider` this is `{}`.
 */
export function useQueryResults(): Readonly<Record<string, QueryResult>> {
  return useContext(QueryResultsContext);
}

/**
 * What a filtered consumer needs to run its own variant of a block: the
 * block's interpolated SQL + params, and the page's table-registration gate
 * (a filtered query waits for the same registration the registry runs on).
 * `registered` is null until the provider's first effect has created it.
 */
export interface QuerySource {
  readonly interpolated: Readonly<Record<string, InterpolatedQuery>>;
  readonly registered: Promise<RegistrationOutcome> | null;
  /** Blocks the registry skips because only an aggregate chart reads them. */
  readonly aggregateOnly: ReadonlySet<string>;
  /**
   * Starts the live DuckDB path now instead of waiting for a block or param
   * change. A no-op outside a provider and once the engine is live.
   */
  readonly activate: () => void;
}

const NO_AGGREGATE_ONLY: ReadonlySet<string> = new Set();
const NO_ACTIVATE = () => undefined;

const QuerySourceContext = createContext<QuerySource>({
  interpolated: {},
  registered: null,
  aggregateOnly: NO_AGGREGATE_ONLY,
  activate: NO_ACTIVATE,
});

/** The page's interpolated blocks + registration gate; the default outside a provider has neither. */
export function useQuerySource(): QuerySource {
  return useContext(QuerySourceContext);
}

/**
 * Page-scoped query registry: on mount it registers `sqlTables` (config ∪
 * page, merged upstream) against the app's DuckDB service, then interpolates
 * every named ` ```sql ` block once (memoized — also exposed through
 * `useQuerySource` for filtered consumers) and runs them through the
 * `DuckDb` port, publishing a `name → QueryResult` map.
 *
 * Registration is signature-gated so a remount with the same source-set
 * (StrictMode, re-render churn) registers once; a genuinely new mount
 * re-registers, which is why registration itself is `CREATE OR REPLACE`.
 * A param change re-runs only the blocks whose interpolated SQL or bound
 * params it changed — a fence that never reads `{{params.*}}` keeps its
 * result and its in-flight query, so a filter input whose bounds read that
 * fence stays enabled through its own changes. Unmount aborts in-flight
 * queries: each stops reading at its next batch (run-query's interrupt
 * handler).
 *
 * Under `biac dev`, `dataUpdates` reports each changed `data/` file; a
 * change to one of `sqlTables`' sources re-registers them all and publishes
 * a new registration, so every block and filtered consumer re-runs in place.
 *
 * @example
 * <QueryRegistryProvider sqlBlocks={page.sqlBlocks} sqlTables={page.sqlTables} params={search}>
 *   <Content components={mdxComponents} />
 * </QueryRegistryProvider>
 */
export function QueryRegistryProvider({
  sqlBlocks,
  sqlTables,
  params,
  translations,
  dataUpdates,
  initialSnapshots,
  children,
}: {
  sqlBlocks: readonly SqlBlock[];
  sqlTables: SqlTableMap;
  params: Readonly<Record<string, unknown>>;
  /** The page's translations in its language, for `{{$translations.*}}`. */
  translations?: TranslationMap;
  dataUpdates?: DataUpdateSubscription;
  /** Build-time results for every block, when the page carries them. */
  initialSnapshots?: PageQuerySnapshots;
  children: ReactNode;
}) {
  const db = useDuckDb();
  const interpolated = useStableInterpolation(sqlBlocks, {
    params,
    translations,
  });
  const aggregateOnly = useMemo(
    () =>
      new Set(
        sqlBlocks
          .filter((block) => block.aggregateOnly === true)
          .map((block) => block.name),
      ),
    [sqlBlocks],
  );
  const [results, setResults] = useState<Record<string, QueryResult>>(() =>
    initialResults(sqlBlocks, interpolated, aggregateOnly, initialSnapshots),
  );
  const snapshotsMatch =
    initialSnapshots !== undefined &&
    snapshotsMatchBlocks(
      sqlBlocks,
      interpolated,
      aggregateOnly,
      initialSnapshots,
    );
  const [liveRequested, setLiveRequested] = useState(!snapshotsMatch);
  const activate = useCallback(() => setLiveRequested(true), []);
  if (!snapshotsMatch && !liveRequested) setLiveRequested(true);
  const live = liveRequested || !snapshotsMatch;
  const registered = useTableRegistration(sqlTables, dataUpdates, live);
  const blockRuns = useRef<BlockRuns | null>(null);

  useEffect(() => {
    if (!live || !registered) return;
    const runs = runsFor(blockRuns, registered);
    seedSnapshotRuns(
      runs,
      sqlBlocks,
      interpolated,
      aggregateOnly,
      initialSnapshots,
    );
    const stale = new Set(
      [...staleBlocks(runs, interpolated)].filter(
        (name) => !aggregateOnly.has(name),
      ),
    );
    if (stale.size === 0) return;
    setResults((prev) => withLoading(prev, interpolated, stale));
    runStaleBlocks({
      runs,
      stale,
      interpolated,
      db,
      registered,
      setResults,
      aggregateOnly,
    });
  }, [
    db,
    registered,
    interpolated,
    aggregateOnly,
    live,
    sqlBlocks,
    initialSnapshots,
  ]);
  useEffect(() => () => abortRuns(blockRuns), []);

  const source = useMemo(
    () => ({ interpolated, registered, aggregateOnly, activate }),
    [interpolated, registered, aggregateOnly, activate],
  );
  return (
    <QueryResultsContext.Provider value={results}>
      <QuerySourceContext.Provider value={source}>
        {children}
      </QuerySourceContext.Provider>
    </QueryResultsContext.Provider>
  );
}

type Registration = Promise<RegistrationOutcome>;

/** What a block's `{{params.*}}` and `{{$translations.*}}` tokens bind to. */
type BlockBindings = Pick<InterpolationContext, "params" | "translations">;

/**
 * The page's current table registration: created on mount (once per
 * source-set signature), and replaced whenever `dataUpdates` reports a
 * change to one of `sqlTables`' sources. The dev server broadcasts every
 * data change to every open page, so each page drops paths it does not
 * read. The whole set re-registers so a page whose last registration
 * failed recovers too.
 */
function useTableRegistration(
  sqlTables: SqlTableMap,
  dataUpdates: DataUpdateSubscription | undefined,
  enabled: boolean,
): Registration | null {
  const db = useDuckDb();
  const registration = useRef<{ sig: string; done: Registration } | null>(null);
  const [registered, setRegistered] = useState<Registration | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const sig = signatureOf(sqlTables);
    const register = (refresh: boolean) => {
      const done = registerAll(db, sqlTables, refresh);
      registration.current = { sig, done };
      setRegistered(done);
    };
    if (registration.current?.sig !== sig) register(false);
    if (!dataUpdates) return;
    const sources = new Set(Object.values(sqlTables));
    return dataUpdates((update) => {
      if (sources.has(update.path)) register(true);
    });
  }, [db, sqlTables, dataUpdates, enabled]);
  return registered;
}

/**
 * Every block interpolated against `bindings` (the page's params and
 * translations), reusing the previous render's
 * `InterpolatedQuery` object for each block whose SQL, params and errors
 * are unchanged — identity is what tells the run effect and filtered
 * consumers (`useFilteredQueryClient`'s connect effect) that a block did
 * not change. Derived state from the previous render, React's sanctioned
 * alternative to reading a ref during render.
 */
function useStableInterpolation(
  sqlBlocks: readonly SqlBlock[],
  { params, translations }: BlockBindings,
): Readonly<Record<string, InterpolatedQuery>> {
  const fresh = useMemo(
    () => interpolateBlocks(sqlBlocks, { params, translations }),
    [sqlBlocks, params, translations],
  );
  const [stable, setStable] = useState(() => ({ fresh, queries: fresh }));
  if (stable.fresh === fresh) return stable.queries;
  const queries = reuseUnchanged(stable.queries, fresh);
  setStable({ fresh, queries });
  return queries;
}

function interpolateBlocks(
  sqlBlocks: readonly SqlBlock[],
  bindings: BlockBindings,
): Record<string, InterpolatedQuery> {
  const queries = Object.fromEntries(
    sqlBlocks.map((block) => [block.name, block.sql]),
  );
  return Object.fromEntries(
    sqlBlocks.map((block) => [
      block.name,
      interpolateQuery(
        block.sql,
        { ...bindings, queries },
        new Set([block.name]),
      ),
    ]),
  );
}

function reuseUnchanged(
  previous: Readonly<Record<string, InterpolatedQuery>>,
  next: Readonly<Record<string, InterpolatedQuery>>,
): Record<string, InterpolatedQuery> {
  return Object.fromEntries(
    Object.entries(next).map(([name, query]) => {
      const before = previous[name];
      const same = before && JSON.stringify(before) === JSON.stringify(query);
      return [name, same ? before : query];
    }),
  );
}

/** The query each block last started and its shared run key, per registration. */
interface BlockRuns {
  readonly registration: Promise<RegistrationOutcome>;
  readonly byName: Map<
    string,
    { readonly query: InterpolatedQuery; readonly key: string }
  >;
  /** One query per identical `(sql, params)` key; blocks with the same key share it. */
  readonly byKey: Map<
    string,
    {
      readonly control: AbortController;
      readonly promise: Promise<QueryResult>;
    }
  >;
}

/** The runs made against `registration` — a new registration starts over. */
function runsFor(
  blockRuns: { current: BlockRuns | null },
  registration: Promise<RegistrationOutcome>,
): BlockRuns {
  if (blockRuns.current?.registration !== registration) {
    abortRuns(blockRuns);
    blockRuns.current = { registration, byName: new Map(), byKey: new Map() };
  }
  return blockRuns.current;
}

/**
 * Names whose current query differs from the one last started; runs of
 * blocks no longer on the page (or replaced) are aborted once nothing uses
 * their shared key.
 */
function staleBlocks(
  runs: BlockRuns,
  interpolated: Readonly<Record<string, InterpolatedQuery>>,
): ReadonlySet<string> {
  for (const [name] of runs.byName) {
    if (!(name in interpolated)) runs.byName.delete(name);
  }
  const stale = new Set<string>();
  for (const [name, query] of Object.entries(interpolated)) {
    const run = runs.byName.get(name);
    if (run?.query === query) continue;
    runs.byName.delete(name);
    stale.add(name);
  }
  abortOrphanKeys(runs);
  return stale;
}

function abortOrphanKeys(runs: BlockRuns): void {
  const used = new Set([...runs.byName.values()].map((run) => run.key));
  for (const [key, run] of runs.byKey) {
    if (used.has(key)) continue;
    run.control.abort();
    runs.byKey.delete(key);
  }
}

function abortRuns(blockRuns: { current: BlockRuns | null }): void {
  const runs = blockRuns.current;
  if (!runs) return;
  for (const run of runs.byKey.values()) run.control.abort();
  blockRuns.current = null;
}

interface RunContext {
  readonly runs: BlockRuns;
  readonly interpolated: Readonly<Record<string, InterpolatedQuery>>;
  readonly db: DuckDbService;
  readonly registered: Promise<RegistrationOutcome>;
  readonly setResults: Dispatch<SetStateAction<Record<string, QueryResult>>>;
}

/** Starts (or shares) one query per distinct `(sql, params)` key. */
function runStaleBlocks(
  context: RunContext & {
    readonly stale: ReadonlySet<string>;
    readonly aggregateOnly: ReadonlySet<string>;
  },
): void {
  const groups = new Map<string, string[]>();
  for (const name of context.stale) {
    if (context.aggregateOnly.has(name)) continue;
    const query = context.interpolated[name];
    if (!query) continue;
    const key = queryKey(query);
    const names = groups.get(key);
    if (names) names.push(name);
    else groups.set(key, [name]);
  }
  for (const [key, names] of groups) {
    runGroup(context, key, names);
  }
}

function runGroup(
  context: RunContext,
  key: string,
  names: readonly string[],
): void {
  const { runs, interpolated } = context;
  const query = interpolated[names[0]!]!;
  for (const name of names) runs.byName.set(name, { query, key });
  const existing = runs.byKey.get(key);
  if (existing && !existing.control.signal.aborted) {
    void existing.promise.then((result) =>
      publish(context, key, names, result),
    );
    return;
  }
  startSharedRun(context, key, names, query);
}

function startSharedRun(
  context: RunContext,
  key: string,
  names: readonly string[],
  query: InterpolatedQuery,
): void {
  const control = new AbortController();
  const promise = runBlock(
    context.db,
    context.registered,
    names[0]!,
    query,
    control.signal,
  );
  context.runs.byKey.set(key, { control, promise });
  void promise.then((result) => {
    if (!control.signal.aborted) publish(context, key, names, result);
  });
}

function publish(
  context: RunContext,
  key: string,
  names: readonly string[],
  result: QueryResult,
): void {
  const live = names.filter(
    (name) => context.runs.byName.get(name)?.key === key,
  );
  if (live.length === 0) return;
  context.setResults((prev) => withPublished(prev, live, result));
}

function withPublished(
  prev: Readonly<Record<string, QueryResult>>,
  names: readonly string[],
  result: QueryResult,
): Record<string, QueryResult> {
  const next = { ...prev };
  let changed = false;
  for (const name of names) {
    if (!(name in prev)) continue;
    next[name] = result;
    changed = true;
  }
  return changed ? next : prev;
}

/** The page's blocks, `stale` ones reset to loading, the rest kept. */
function withLoading(
  prev: Readonly<Record<string, QueryResult>>,
  interpolated: Readonly<Record<string, InterpolatedQuery>>,
  stale: ReadonlySet<string>,
): Record<string, QueryResult> {
  return Object.fromEntries(
    Object.keys(interpolated).map((name) => [
      name,
      stale.has(name) ? LOADING : (prev[name] ?? LOADING),
    ]),
  );
}

const LOADING: QueryResult = { status: "loading" };

function signatureOf(tables: SqlTableMap): string {
  return JSON.stringify(Object.entries(tables).sort());
}

/**
 * Registers every source, one at a time, and settles to an outcome instead
 * of rejecting — the first failure names itself and leaves the promise
 * safe to read from many consumers.
 */
async function registerAll(
  db: DuckDbService,
  tables: SqlTableMap,
  refresh: boolean,
): Promise<RegistrationOutcome> {
  // Independent files register concurrently; the port serialises only two
  // registrations of the same source path.
  const settled = await Promise.allSettled(
    Object.entries(tables).map(([name, source]) =>
      db.registerTable(name, source, { refresh }),
    ),
  );
  const failure = settled.find(
    (outcome): outcome is PromiseRejectedResult =>
      outcome.status === "rejected",
  );
  return failure ? { ok: false, error: failure.reason } : { ok: true };
}
