import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { DataType, type Table, type TypeMap } from "apache-arrow";
import { DUCKDB_QUERY_CASTS } from "../contract/duckdb-query-casts.js";

/** One query result row, cells already in the browser's JS-native shape. */
export type EngineRow = Record<string, unknown>;

interface BlockingStatement {
  query(...params: unknown[]): Table;
  close(): void;
}

interface BlockingConnection {
  query(sql: string): Table;
  prepare(sql: string): BlockingStatement;
  close(): void;
}

interface BlockingHandle {
  instantiate(): Promise<void>;
  open(options: { query: unknown }): void;
  connect(): BlockingConnection;
}

interface BlockingModule {
  createDuckDB: (
    bundles: { eh: { mainModule: string }; mvp: { mainModule: string } },
    logger: unknown,
    runtime: unknown,
  ) => Promise<BlockingHandle>;
  VoidLogger: new () => unknown;
  NODE_RUNTIME: unknown;
}

/**
 * A Node-side DuckDB-WASM connection for build-time query snapshots: the
 * same engine, version and casts the browser runs, through its node
 * blocking bindings so no server or second dialect is introduced.
 */
export interface NodeQueryEngine {
  /** Runs `sql` with `?` placeholders bound positionally. */
  rows(sql: string, params?: readonly unknown[]): EngineRow[];
  /** Releases the connection and underlying engine. */
  close(): void;
}

/**
 * Opens the pinned duckdb-wasm node blocking engine with the browser's casts.
 *
 * @example
 * const engine = await openNodeQueryEngine();
 * engine.rows("select 1 as n"); // → [{ n: 1 }]
 */
export async function openNodeQueryEngine(): Promise<NodeQueryEngine> {
  const require = createRequire(import.meta.url);
  const bindingPath =
    require.resolve("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs");
  const wasmDir = dirname(bindingPath);
  const bindings = require(bindingPath) as BlockingModule;
  const bundle = (name: string) => ({
    mainModule: join(wasmDir, `duckdb-${name}.wasm`),
  });
  const handle = await bindings.createDuckDB(
    { eh: bundle("eh"), mvp: bundle("mvp") },
    new bindings.VoidLogger(),
    bindings.NODE_RUNTIME,
  );
  await handle.instantiate();
  handle.open({ query: DUCKDB_QUERY_CASTS });
  const connection = handle.connect();
  return {
    rows(sql, params = []) {
      if (params.length === 0) return rowsOf(connection.query(sql));
      const statement = connection.prepare(sql);
      try {
        return rowsOf(statement.query(...params));
      } finally {
        statement.close();
      }
    },
    close() {
      connection.close();
    },
  };
}

/**
 * Arrow table → plain row objects with date/timestamp columns as `Date`,
 * matching `src/web/src/features/data/to-rows.ts` so snapshot rows are the
 * exact cells the browser engine would return.
 */
function rowsOf<T extends TypeMap>(table: Table<T>): EngineRow[] {
  const dateFields = table.schema.fields
    .filter(
      (field) =>
        DataType.isDate(field.type) || DataType.isTimestamp(field.type),
    )
    .map((field) => field.name);
  return table.toArray().map((row) => {
    const plain = row.toJSON() as EngineRow;
    for (const name of dateFields) {
      if (typeof plain[name] === "number") {
        plain[name] = new Date(plain[name] as number);
      }
    }
    return plain;
  });
}
