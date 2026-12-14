import type { RemoteSource, SourceMap } from "@contract/config";
import type { RegisterOptions } from "./data-service";
import { dataBaseUrl, dataUrl } from "./data-url";
import { identifier, stringLiteral } from "./sql-identifier";
import { DataError } from "./types";

/**
 * The `ATTACH`-issuing slice of a duckdb connection — declared rather than
 * imported so a test drives it without wasm.
 */
export interface AttachConnection {
  query(sql: string): Promise<unknown>;
  close(): Promise<void>;
}

/**
 * The HTTP status a source answers. Asked only after an attach already
 * failed: DuckDB's own reader reports a refused or missing response as one
 * "Failed to attach database" line with no status in it.
 */
export type StatusProbe = (url: string) => Promise<number>;

/** A project's declared sources, attachable on demand. */
export interface SourceAttachments {
  /**
   * Attaches the declared sources this engine does not hold yet — a no-op
   * once they are. A failure is kept, so a later call rejects with it
   * instead of asking the host again; `refresh` re-attaches, detaching a
   * catalog an earlier attach created first.
   */
  attach(options?: RegisterOptions): Promise<void>;
}

/** One engine's attach state: what it holds, and what it failed to hold. */
interface AttachState {
  readonly attached: Set<string>;
  readonly failed: Map<string, Error>;
}

/** One source as its config declares it: the catalog name → the source. */
type DeclaredSource = readonly [string, RemoteSource];

/** One attempt's inputs: what it knows about the engine it attaches to. */
interface AttachRun {
  readonly state: AttachState;
  readonly probeStatus: StatusProbe;
  readonly refresh: boolean;
  /** Where a `data/…` source resolves; the deployment's base when absent. */
  readonly dataBase: string | undefined;
}

/**
 * The one place a declared source becomes a DuckDB catalog. `sources` is a
 * project's `sources` map, `biac.config.ts` having validated every entry
 * before it reaches the browser, and each source attaches read-only under
 * the name its entry is keyed by — so a page's SQL reads `warehouse.orders`
 * with no change to `sql:` or to a widget's `data="…"` reference. A second
 * `ATTACH` of one name fails in DuckDB (`database with name … already
 * exists`), so this is the engine's only attach site and it remembers what
 * it attached: one attach serves the whole connection pool, because a
 * catalog is visible from every connection of the instance.
 *
 * An entry's `url` reaches the attach as the absolute URL the browser
 * fetches: a `data/…` database resolves against `dataBase`, the same base a
 * `sql:` table resolves under, and an absolute URL passes through.
 *
 * A failure names the source, its host and — recovered by one plain `GET` —
 * the HTTP status, with a signed URL's query string redacted: the message
 * reaches the page's inline error face, and a signature in it would undo the
 * credential hygiene the source was declared for.
 *
 * @example
 * const attachments = sourceAttachments(config.sources, async () => (await db.connect()));
 * await attachments.attach(); // then any query may read `warehouse.orders`
 */
export function sourceAttachments(
  sources: SourceMap,
  connect: () => Promise<AttachConnection>,
  probeStatus: StatusProbe = httpStatus,
  dataBase?: string,
): SourceAttachments {
  const state: AttachState = { attached: new Set(), failed: new Map() };
  // One attempt at a time: a page's widgets query together while the engine
  // boots, and two overlapping attaches of one name would race the catalog.
  let running: Promise<void> | null = null;

  return {
    attach(options = {}) {
      const refresh = options.refresh ?? false;
      const failure = refresh ? undefined : state.failed.values().next().value;
      if (failure) return Promise.reject(failure);
      const pending = pendingSources(sources, state, refresh);
      if (pending.length === 0) return Promise.resolve();
      running ??= attachEach(connect, pending, {
        state,
        probeStatus,
        refresh,
        dataBase,
      }).finally(() => {
        running = null;
      });
      return running;
    },
  };
}

/** The SQL that attaches one declared source read-only under its catalog name. */
export function attachStatement(name: string, source: RemoteSource): string {
  return `ATTACH ${stringLiteral(source.url)} AS ${identifier(name)} (READ_ONLY)`;
}

/** The SQL that drops the catalog an earlier attach created. */
function detachStatement(name: string): string {
  return `DETACH ${identifier(name)}`;
}

/**
 * `url` as an error message may carry it: no query string, hence no
 * credential a signed URL put there.
 *
 * @example
 * redactedUrl("https://h/w.duckdb?X-Amz-Signature=abc");
 * // → "https://h/w.duckdb?<redacted>"
 */
export function redactedUrl(url: string): string {
  const { origin, pathname, search } = new URL(url);
  return search === ""
    ? `${origin}${pathname}`
    : `${origin}${pathname}?<redacted>`;
}

/** The sources this attempt still owes: all of them on a refresh. */
function pendingSources(
  sources: SourceMap,
  state: AttachState,
  refresh: boolean,
): DeclaredSource[] {
  const declared = Object.entries(sources);
  return refresh
    ? declared
    : declared.filter(([name]) => !state.attached.has(name));
}

/** Every pending source on one connection, in declaration order. */
async function attachEach(
  connect: () => Promise<AttachConnection>,
  pending: readonly DeclaredSource[],
  run: AttachRun,
): Promise<void> {
  const connection = await connect();
  try {
    for (const [name, source] of pending) {
      await attachOne(connection, name, source, run);
    }
  } finally {
    await connection.close();
  }
}

/** One attach, forgetting the name first so a failed refresh stays retryable. */
async function attachOne(
  connection: AttachConnection,
  name: string,
  source: RemoteSource,
  run: AttachRun,
): Promise<void> {
  const { state } = run;
  const target = reachable(source, run.dataBase);
  try {
    if (run.refresh && state.attached.has(name)) {
      await connection.query(detachStatement(name));
    }
    state.attached.delete(name);
    await connection.query(attachStatement(name, target));
    state.attached.add(name);
    state.failed.delete(name);
  } catch (cause) {
    state.attached.delete(name);
    const failure = await attachFailure(name, target, cause, run.probeStatus);
    state.failed.set(name, failure);
    throw failure;
  }
}

/** A source as the browser fetches it: a `data/…` form resolved under the base. */
function reachable(
  source: RemoteSource,
  dataBase: string | undefined,
): RemoteSource {
  if (URL.canParse(source.url)) return source;
  return { url: dataUrl(source.url, dataBase ?? dataBaseUrl()) };
}

/** The failure a page shows: the source, its host, and the status behind it. */
async function attachFailure(
  name: string,
  source: RemoteSource,
  cause: unknown,
  probeStatus: StatusProbe,
): Promise<DataError> {
  const status = await probedStatus(source.url, probeStatus);
  return new DataError({
    operation: "attach",
    detail: `${name} → ${redactedUrl(source.url)}`,
    cause: status === null ? cause : new Error(`HTTP ${status}`),
  });
}

/** The status to lead with, or `null` when the host cannot be reached at all. */
async function probedStatus(
  url: string,
  probeStatus: StatusProbe,
): Promise<number | null> {
  try {
    return await probeStatus(url);
  } catch {
    // An unreachable host has no status to report, and DuckDB's own error is
    // then the only evidence there is — it stays the cause.
    return null;
  }
}

/** The status a plain GET answers; throws when no response arrives. */
async function httpStatus(url: string): Promise<number> {
  return (await fetch(url)).status;
}
