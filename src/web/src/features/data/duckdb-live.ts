import { AsyncDuckDB, selectBundle, VoidLogger } from "@duckdb/duckdb-wasm";
import type { SourceMap } from "@contract/config";
import { sourceAttachments, type StatusProbe } from "./attach-source";
import { AsyncMutex } from "./async-mutex";
import { duckDbBundles } from "./bundles";
import { connectionPool, type ConnectionPool } from "./connection-pool";
import type { DuckDbService } from "./data-service";
import { dataBaseUrl } from "./data-url";
import { DUCKDB_QUERY_CASTS } from "./duckdb-query-casts";
import {
  bundledExtensionsEnabled,
  extensionRepositoryUrl,
  installBundledExtensions,
} from "./extension-boot";
import { registerSource } from "./register-source";
import { runQuery } from "./run-query";
import { toRows } from "./to-rows";
import { DataError } from "./types";

/** A data port plus the teardown that kills the worker it owns. */
export interface LiveDuckDb {
  readonly service: DuckDbService;
  /** Boots the worker now instead of on the first query. */
  warm(): Promise<void>;
  /** Terminates the worker; the next call boots a new one. */
  dispose(): Promise<void>;
}

/**
 * The live `DuckDb` service: one lazily-acquired `AsyncDuckDB` whose worker
 * dies on `dispose()`. A page with no SQL never pays the wasm.
 *
 * `dataBase` overrides where the data files and the pinned extension
 * repository live: an exported widget module passes its deployment base
 * (`new URL("../", import.meta.url)` in `mount-widget.tsx`), so registration
 * resolves `data/…` and `_duckdb/…` beside the module instead of under the
 * host page's root. The SPA passes nothing — the page's origin plus the
 * baked base path.
 *
 * `openDatabase` replaces the wasm bootstrap in tests: jsdom has no
 * Worker/wasm, so the lazy and dispose behaviour is unit-tested against a
 * fake instance and the real bundle stays with the e2e-browser specs. It
 * receives the resolved extension repository URL so a test can pin which
 * base the runtime chose. `probeStatus` replaces the HTTP status recovery of
 * a failed attach for the same reason — no unit test reaches a host.
 *
 * `sources` is the project's declared remote sources: each attaches read-only
 * when the engine opens, once, and every query then reads it by its catalog
 * name.
 *
 * @example
 * const live = duckDbLive({ dataBase: "https://biac.example.com/biac/" });
 * await live.service.queryRows("select 1");
 * await live.dispose();
 */
export function duckDbLive(
  options: {
    dataBase?: string;
    sources?: SourceMap;
    probeStatus?: StatusProbe;
    extensionRepository?: string;
    openDatabase?: (extensionRepository: string) => Promise<AsyncDuckDB>;
  } = {},
): LiveDuckDb {
  // One mutex per source path: a re-registration drops and re-reads that
  // path, so two overlapping registrations of one source would drop the
  // file under the other's read — duckdb then fails it with "No files
  // found that match the pattern". Different sources have no such shared
  // state and register in parallel.
  const registrations = new Map<string, AsyncMutex>();
  // `name → source` already materialized. A static route switch re-runs the
  // page's registration with the same pairs; without this memo it would
  // drop and re-read every file. A dev data change asks for `refresh`.
  const registered = new Map<string, string>();
  // One attempt per pair in flight: a route loader's eager registration and
  // the registry's own call share it, so a failing source is fetched once.
  const attempts = new Map<string, Promise<void>>();
  let pool: ConnectionPool | null = null;
  let opening: Promise<AsyncDuckDB> | null = null;

  // The extension repository sits beside the site's data under the same
  // base; an explicit URL wins so tests and hosts can point it elsewhere.
  const extensionRepository =
    options.extensionRepository ??
    extensionRepositoryUrl(options.dataBase ?? dataBaseUrl());
  // Nothing boots until the first call: a page without SQL never fetches
  // the wasm bundle, and a disposed service boots again on the next call
  // (StrictMode unmounts and remounts in dev).
  const open = options.openDatabase ?? openDuckDb;
  const database = () => (opening ??= open(extensionRepository));
  const connections = async () => (pool ??= connectionPool(await database()));
  // A declared source attaches once, when the engine opens, and a query then
  // reads it by catalog name: duckdb has no query-time ATTACH, and the
  // catalog is instance-global, so one attach serves every pooled connection.
  const sources = sourceAttachments(
    options.sources ?? {},
    async () => (await database()).connect(),
    options.probeStatus,
    options.dataBase,
  );

  const service: DuckDbService = {
    registerTable: async (name, source, registerOptions = {}) => {
      const key = `${name}\u0000${source}`;
      const running = attempts.get(key);
      if (running && !registerOptions.refresh) return running;
      const attempt = registerPair(
        database,
        registrations,
        registered,
        name,
        source,
        registerOptions.refresh ?? false,
        options.dataBase,
      );
      attempts.set(key, attempt);
      const forget = () => {
        if (attempts.get(key) === attempt) attempts.delete(key);
      };
      void attempt.then(forget, forget);
      return attempt;
    },
    query: async (sql, params = [], queryOptions) => {
      // A failed attach reaches every query of this engine, with the source,
      // its host and the status; a broken source leaves nothing trustworthy.
      await sources.attach();
      markFirstQuery();
      return runQuery(await connections(), sql, params, queryOptions?.signal);
    },
    queryRows: async (sql, params = [], queryOptions) =>
      toRows(await service.query(sql, params, queryOptions)),
  };

  return {
    service,
    warm: async () => {
      await database();
    },
    async dispose() {
      const pending = opening;
      opening = null;
      const borrowed = pool;
      pool = null;
      // Close connections before terminating the worker: duckdb-wasm frees a
      // connection on disconnect, so a close posted after termination runs
      // on freed memory.
      await borrowed?.closeAll();
      if (!pending) return;
      const db = await pending.catch(() => null);
      await db?.terminate();
    },
  };
}

/**
 * selectBundle → worker → instantiate → open → install/load the pinned
 * extensions from the site's own origin. `DUCKDB_QUERY_CASTS` keeps
 * timestamps/ints/decimals in JS-native types for widgets.
 */
async function openDuckDb(extensionRepository: string): Promise<AsyncDuckDB> {
  mark("biac:duckdb-boot");
  try {
    const bundle = await selectBundle(duckDbBundles);
    if (!bundle.mainWorker) {
      throw new Error("selected duckdb-wasm bundle has no worker script");
    }
    const db = new AsyncDuckDB(
      new VoidLogger(),
      await startWorker(bundle.mainWorker),
    );
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    mark("biac:duckdb-instantiated");
    await db.open({ query: DUCKDB_QUERY_CASTS });
    mark("biac:duckdb-ready");
    // Without the opt-in extensions package this build has no same-origin
    // repository, so DuckDB's own install path (the public host) stays in
    // charge, exactly as before extensions were vendored.
    if (bundledExtensionsEnabled()) {
      await installBundledExtensions(() => db.connect(), extensionRepository);
    }
    // The cache exists for re-reads a static deployment never does: only
    // `biac dev` re-registers a path whose bytes changed on disk.
    if (import.meta.env.DEV) await disableExternalFileCache(db);
    return db;
  } catch (cause) {
    throw new DataError({
      operation: "instantiate",
      detail: "duckdb-wasm bootstrap",
      cause,
    });
  }
}

/**
 * DuckDB's external file cache keeps a file's bytes and size by path, so
 * once a data file changes under `biac dev` a re-registration reads the
 * old copy — a smaller parquet fails "No magic bytes found at end of
 * file". Tables are materialized at registration, so only registration
 * reads go through the cache.
 */
async function disableExternalFileCache(db: AsyncDuckDB): Promise<void> {
  const connection = await db.connect();
  try {
    await connection.query("SET GLOBAL enable_external_file_cache = false");
  } finally {
    await connection.close();
  }
}

/** One registration attempt, serialised against the same source only. */
async function registerPair(
  database: () => Promise<AsyncDuckDB>,
  registrations: Map<string, AsyncMutex>,
  registered: Map<string, string>,
  name: string,
  source: string,
  refresh: boolean,
  dataBase: string | undefined,
): Promise<void> {
  const db = await database();
  let mutex = registrations.get(source);
  if (!mutex) {
    mutex = new AsyncMutex();
    registrations.set(source, mutex);
  }
  await mutex.runExclusive(async () => {
    if (!refresh && registered.get(name) === source) return;
    // Forgetting first keeps a failed refresh retryable: the table was
    // dropped, so the next registration must not be skipped.
    registered.delete(name);
    await registerTable(db, name, source, dataBase);
    registered.set(name, source);
  });
}

/**
 * Registers one table on a fresh connection. Registrations run one at a
 * time (`AsyncMutex` above): each drops and re-registers its file, so two
 * overlapping registrations of one source (a page left mid-load while the
 * next registers the same project-wide table) would drop the file under
 * the other's read — duckdb then fails it with "No files found that match
 * the pattern".
 */
async function registerTable(
  db: AsyncDuckDB,
  name: string,
  source: string,
  dataBase: string | undefined,
): Promise<void> {
  const fail = (cause: unknown) =>
    new DataError({
      operation: "registerTable",
      detail: `${name} ← ${source}`,
      cause,
    });
  let connection;
  try {
    connection = await db.connect();
  } catch (cause) {
    throw fail(cause);
  }
  try {
    await registerSource(db, connection, name, source, dataBase);
  } catch (cause) {
    throw fail(cause);
  } finally {
    await connection.close();
  }
}

/**
 * User Timing marks on the boot path, so a profiler reads when the wasm was
 * ready and when the first query started on a real page — times are
 * navigation-relative and cost nothing when unobserved.
 */
let firstQueryMarked = false;

function markFirstQuery(): void {
  if (firstQueryMarked) return;
  firstQueryMarked = true;
  mark("biac:first-query");
}

function mark(name: string): void {
  performance.mark(name);
}

/**
 * A worker's URL resolves against the document's location and the script
 * must be same-origin with the document
 * (https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker). The
 * SPA's worker is; an exported module's lives on the publishing origin, so
 * its script is fetched and started from a blob URL — same-origin by
 * construction. The fetch needs the module CORS grant (the wasm/worker
 * assets answer the origins the module grant lists).
 */
async function startWorker(url: string): Promise<Worker> {
  if (new URL(url, location.href).origin === location.origin) {
    return new Worker(url);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `fetch ${url} → HTTP ${response.status} — the duckdb worker script`,
    );
  }
  const source = await response.text();
  const blob = new Blob([source], { type: "text/javascript" });
  return new Worker(URL.createObjectURL(blob));
}
