import type { Table } from "apache-arrow";
import type { Row } from "./types";

/** Per-call cancellation: aborting rejects the call with a `DataError`. */
export interface QueryOptions {
  readonly signal?: AbortSignal;
}

/** Registration options: `refresh` re-reads a source already registered. */
export interface RegisterOptions {
  /**
   * Re-register even though the same `name ← source` pair is cached. The
   * dev server sets it when the file behind a source changed; a static
   * route switch leaves it unset so an unchanged table is never dropped
   * and re-materialized.
   */
  readonly refresh?: boolean;
}

/**
 * The data port: everything page SQL needs from the engine. Arrow `Table`
 * stays available for consumers that want batches directly; `queryRows` is
 * the widget-facing shape.
 */
export interface DuckDbService {
  /**
   * Registers a `sql:` source (`data/…` path) under `name`. A pair already
   * registered is a no-op unless `options.refresh` forces a re-read.
   */
  registerTable(
    name: string,
    source: string,
    options?: RegisterOptions,
  ): Promise<void>;
  /**
   * Runs `sql` on a free connection; positional `?` placeholders bind from
   * `params`. Aborting `options.signal` stops reading and rejects.
   */
  query(
    sql: string,
    params?: readonly unknown[],
    options?: QueryOptions,
  ): Promise<Table>;
  /** `query` with rows converted to plain objects. */
  queryRows(
    sql: string,
    params?: readonly unknown[],
    options?: QueryOptions,
  ): Promise<Row[]>;
}
