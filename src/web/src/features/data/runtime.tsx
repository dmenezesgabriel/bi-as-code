import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { SourceMap } from "@contract/config";
import type { LiveDuckDb } from "./duckdb-live";
import type { DuckDbService } from "./data-service";
import type { SqlTableMap } from "../pages/types";

/**
 * The app's data port. `useDuckDb` throws outside a provider rather than
 * handing back a service that would fail on its first call, so a missing
 * provider names itself at the call site.
 */
const DuckDbContext = createContext<DuckDbService | null>(null);

let shared: LiveDuckDb | null = null;

/** The DuckDB-WASM runtime and Arrow live behind this dynamic import so a
 * prose page's entry graph never reaches them; only the first warm/query
 * loads the chunk. */
let duckDbLiveModule: Promise<typeof import("./duckdb-live")> | null = null;

function loadDuckDbLive(): Promise<typeof import("./duckdb-live")> {
  duckDbLiveModule ??= import("./duckdb-live");
  return duckDbLiveModule;
}

/** The live runtime's interface backed by a module that loads on first use. */
function lazyDuckDbLive(sources: SourceMap): LiveDuckDb {
  let live: Promise<LiveDuckDb> | null = null;
  const instance = () =>
    (live ??= loadDuckDbLive().then(({ duckDbLive }) =>
      duckDbLive({ sources }),
    ));
  return {
    service: lazyService(instance),
    warm: () => instance().then((loaded) => loaded.warm()),
    dispose: async () => {
      const pending = live;
      live = null;
      if (!pending) return;
      const loaded = await pending.catch(() => null);
      await loaded?.dispose();
    },
  };
}

function lazyService(instance: () => Promise<LiveDuckDb>): DuckDbService {
  return {
    registerTable: async (name, source, options) =>
      (await instance()).service.registerTable(name, source, options),
    query: async (sql, params, options) =>
      (await instance()).service.query(sql, params, options),
    queryRows: async (sql, params, options) =>
      (await instance()).service.queryRows(sql, params, options),
  };
}

/**
 * The SPA's one live runtime. A shared instance is what lets a route loader
 * start the worker before the provider that consumes it is rendered.
 *
 * `sources` is read once, on the call that creates the runtime: it is the
 * project's `sources` map, and the runtime attaches each entry when the
 * engine opens. A second caller never rebuilds it with a different map.
 */
function sharedDuckDb(sources: SourceMap = {}): LiveDuckDb {
  if (!shared) shared = lazyDuckDbLive(sources);
  return shared;
}

/**
 * Boots the SPA's DuckDB worker and registers the route's tables in the
 * background. Called by a route loader when the page has tables: the wasm
 * download and table materialization overlap the page module's own, so the
 * registry's own registration (and the first query) find them done.
 *
 * A failure here is not reported: this is a prefetch. The registry mounts
 * moments later, registers again and surfaces the error on the page.
 *
 * @example
 * // in the route loader, when entry.sqlTables is non-empty
 * warmDuckDb(entry.sqlTables);
 */
export function warmDuckDb(tables: SqlTableMap): void {
  const live = sharedDuckDb();
  void live.warm();
  for (const [name, source] of Object.entries(tables)) {
    void live.service.registerTable(name, source).catch(() => undefined);
  }
}

/**
 * The SPA's shared DuckDB service for non-React callers such as the dev agent
 * bridge. Passing the project's declared sources matches what the provider
 * hands the same runtime.
 *
 * @example
 * const db = sharedDuckDbService(config.sources);
 * await db.query("select 1");
 */
export function sharedDuckDbService(sources: SourceMap): DuckDbService {
  return sharedDuckDb(sources).service;
}

/**
 * Provides the `DuckDbService` the page's queries run against. `db` is a
 * fake for tests and stories; otherwise the provider owns the live
 * DuckDB-WASM runtime (`live`, or one it builds), whose worker is
 * terminated on unmount and rebuilt on the next call. `sources` is the
 * project's declared remote sources, attached when that runtime's engine
 * opens; a runtime handed in through `live` already carries its own.
 *
 * @example
 * <DuckDbProvider sources={config.sources}>
 *   <RouterProvider router={router} />
 * </DuckDbProvider>
 */
export function DuckDbProvider({
  db,
  live,
  sources = {},
  children,
}: {
  db?: DuckDbService;
  live?: LiveDuckDb;
  sources?: SourceMap;
  children: ReactNode;
}) {
  const [owned] = useState(() => live ?? sharedDuckDb(sources));
  // Only a runtime this provider was handed is its to kill: the SPA's
  // shared one must survive StrictMode's mount/unmount/remount, which would
  // otherwise terminate the worker mid-boot on every dev page.
  const ownsLive = live !== undefined;
  useEffect(
    () => () => {
      if (ownsLive) void owned.dispose();
    },
    [owned, ownsLive],
  );
  return (
    <DuckDbContext.Provider value={db ?? owned.service}>
      {children}
    </DuckDbContext.Provider>
  );
}

/**
 * The page's data port, or `null` outside a provider — for components that
 * render without one (a widget's own error face) and only query when a
 * registry handed them work.
 *
 * @example
 * const db = useOptionalDuckDb();
 * if (!db) return;
 * await db.queryRows("select 1");
 */
export function useOptionalDuckDb(): DuckDbService | null {
  return useContext(DuckDbContext);
}

/**
 * The page's data port. Answers with the service the provider holds; the
 * live one boots its worker on the first call. Throws outside a provider,
 * where a query could never run.
 *
 * @example
 * const db = useDuckDb();
 * const rows = await db.queryRows("select * from orders");
 */
export function useDuckDb(): DuckDbService {
  const db = useOptionalDuckDb();
  if (!db) throw new Error("useDuckDb used outside DuckDbProvider");
  return db;
}
