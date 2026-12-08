import type { QueryConnection } from "./run-query";

/** Where a pool opens its connections — the `AsyncDuckDB` in production. */
export interface ConnectionSource {
  connect(): Promise<QueryConnection>;
}

/** A shared set of DuckDB connections; `connect` borrows one until `close`. */
export interface ConnectionPool extends ConnectionSource {
  /** Releases every idle connection and refuses further borrows. */
  closeAll(): Promise<void>;
}

/**
 * A bounded pool of query connections. duckdb-wasm streams one result per
 * connection, so a page's charts need a connection each while they query;
 * four covers the widgets a route shows at once without re-connecting per
 * query. A borrow past the cap waits for the next release, first come
 * first served.
 *
 * A borrowed connection's `close()` returns it to the pool: `runQuery`
 * closes the connection it was given, and that close is the release.
 *
 * @example
 * const pool = connectionPool(db, 4);
 * const rows = await runQuery(pool, "select 1");
 * await pool.closeAll();
 */
export function connectionPool(
  source: ConnectionSource,
  size = 4,
): ConnectionPool {
  const idle: QueryConnection[] = [];
  const waiting: {
    resolve: (connection: QueryConnection) => void;
    reject: (cause: Error) => void;
  }[] = [];
  let created = 0;
  let closed = false;

  const borrow = async (): Promise<QueryConnection> => {
    // A closed pool has no connections to give and no release coming, so a
    // borrow after `closeAll` is refused instead of queued forever.
    if (closed) throw new Error("connection pool is closed");
    const free = idle.pop();
    if (free) return lease(free);
    if (created < size) return lease(await open());
    return new Promise<QueryConnection>((resolve, reject) =>
      waiting.push({ resolve, reject }),
    ).then(lease);
  };

  // Counted before the await, so two borrows in the same tick cannot both
  // decide there is room for another connection.
  const open = async (): Promise<QueryConnection> => {
    created += 1;
    try {
      return await source.connect();
    } catch (error) {
      created -= 1;
      throw error;
    }
  };

  // A discarded connection frees a slot, so a borrow already queued must get
  // a replacement now: nothing else will release one for it.
  const discard = async (connection: QueryConnection): Promise<void> => {
    created -= 1;
    await connection.close();
    const next = waiting.shift();
    if (!next) return;
    try {
      next.resolve(await open());
    } catch (error) {
      next.reject(error instanceof Error ? error : new Error(String(error)));
    }
  };

  const release = (connection: QueryConnection): void => {
    const next = waiting.shift();
    if (next) {
      next.resolve(connection);
      return;
    }
    if (closed) {
      void connection.close();
      return;
    }
    idle.push(connection);
  };

  const lease = (connection: QueryConnection): QueryConnection => ({
    send: (sql) => connection.send(sql),
    prepare: (sql) => connection.prepare(sql),
    close: async () => release(connection),
    discard: () => discard(connection),
  });

  return {
    connect: borrow,
    async closeAll() {
      closed = true;
      for (const waiter of waiting) {
        waiter.reject(new Error("connection pool closed with a query waiting"));
      }
      waiting.length = 0;
      const released = idle.splice(0, idle.length);
      await Promise.all(released.map((connection) => connection.close()));
    },
  };
}
