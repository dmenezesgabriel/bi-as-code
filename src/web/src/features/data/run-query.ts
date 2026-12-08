import { Table, type RecordBatch, type Schema } from "apache-arrow";
import { DataError } from "./types";

/** The tail of a `send()` — duckdb's `AsyncRecordBatchStreamReader`. */
export interface ResultReader {
  readonly schema: Schema;
  next(): Promise<IteratorResult<RecordBatch>>;
}

export interface PreparedStatementLike {
  send(...params: unknown[]): Promise<ResultReader>;
  close(): Promise<void>;
}

/**
 * Structural slice of `AsyncDuckDBConnection` a query needs — declared, not
 * imported, so tests drive it with plain fakes (no wasm in jsdom).
 */
export interface QueryConnection {
  send(sql: string): Promise<ResultReader>;
  prepare(sql: string): Promise<PreparedStatementLike>;
  close(): Promise<void>;
  /**
   * Disposes the connection instead of returning it to a pool. An aborted
   * query leaves an undrained stream on the connection, so the next query
   * must never borrow it.
   */
  discard?(): Promise<void>;
}

/** `AsyncDuckDB` seen from a query: just the per-query connection factory. */
export interface ConnectionFactory {
  connect(): Promise<QueryConnection>;
}

/**
 * Runs one SQL statement on a fresh connection that closes when the call
 * settles — success, failure or abort alike.
 *
 * `send()` is used rather than `query()` because its result streams in
 * batches, so an aborted run stops reading at the next batch instead of
 * materialising rows nobody will see. `params` bind through a prepared
 * statement as positional `?` placeholders.
 *
 * Nothing is cancelled in the engine. duckdb-wasm's `cancelPendingQuery`
 * acts only on a query still being polled: a prepared send executes its
 * whole query in one request, so the cancel answers `false`, and a polled
 * query it does cancel makes the worker `console.log` the rejection of the
 * next poll (measured on duckdb-wasm 1.32.0).
 *
 * An aborted run is waited for before the connection closes: duckdb-wasm
 * frees a connection on disconnect and checks no handle afterwards, so a
 * fetch or a statement close posted later would run on freed memory.
 *
 * @example
 * const table = await runQuery(db, "select ? as n", [1], signal);
 */
export async function runQuery(
  db: ConnectionFactory,
  sql: string,
  params: readonly unknown[] = [],
  signal?: AbortSignal,
): Promise<Table> {
  const connection = await connect(db, sql);
  try {
    return await readResult(connection, sql, params, signal);
  } finally {
    // A partly read stream is still queued on the connection: hand it back
    // to a pool and the next query would read someone else's rows.
    if (signal?.aborted && connection.discard) await connection.discard();
    else await connection.close();
  }
}

async function connect(
  db: ConnectionFactory,
  sql: string,
): Promise<QueryConnection> {
  try {
    return await db.connect();
  } catch (cause) {
    throw queryError(sql, cause);
  }
}

async function readResult(
  connection: QueryConnection,
  sql: string,
  params: readonly unknown[],
  signal: AbortSignal | undefined,
): Promise<Table> {
  const abandoned = new AbortController();
  const stop = () => abandoned.abort();
  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) abandoned.abort();
  try {
    const table = await sendStatement(
      connection,
      sql,
      params,
      abandoned.signal,
    );
    // A partial table is not a result: the reader stopped before the last
    // batch, so the caller asked for an answer it no longer wants.
    if (abandoned.signal.aborted) throw abortedCause(sql);
    return table;
  } catch (cause) {
    throw cause instanceof DataError ? cause : queryError(sql, cause);
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

async function sendStatement(
  connection: QueryConnection,
  sql: string,
  params: readonly unknown[],
  abandoned: AbortSignal,
): Promise<Table> {
  if (params.length === 0) {
    return materialize(await connection.send(sql), abandoned);
  }
  const statement = await connection.prepare(sql);
  try {
    return await materialize(await statement.send(...params), abandoned);
  } finally {
    await statement.close();
  }
}

/**
 * Drains the stream into a Table, keeping the schema on empty results.
 * Once `abandoned` it asks for no further batch — the partial Table goes
 * to an aborted run, which discards it.
 */
async function materialize(
  reader: ResultReader,
  abandoned: AbortSignal,
): Promise<Table> {
  const batches: RecordBatch[] = [];
  while (!abandoned.aborted) {
    const read = await reader.next();
    if (read.done) break;
    batches.push(read.value);
  }
  return new Table(reader.schema, batches);
}

function abortedCause(sql: string): Error {
  const cause = new Error(`query aborted: ${sql}`);
  cause.name = "AbortError";
  return cause;
}

function queryError(sql: string, cause: unknown): DataError {
  return new DataError({ operation: "query", detail: sql, cause });
}
