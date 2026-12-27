import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  encodeSnapshotRows,
  type PageQuerySnapshots,
  type SnapshotBlock,
} from "../contract/query-snapshots.js";
import {
  openNodeQueryEngine,
  type NodeQueryEngine,
} from "./node-query-engine.js";
import { pageSqlBlocks } from "./page-sql-blocks.js";
import type { ProjectContext } from "./project-context.js";
import { tablesForBlocks } from "./tables-for-blocks.js";
import type { SqlBlock, SqlTableMap } from "./types.js";

/** Result caps above which a block — and so its page — stays live. */
export const SNAPSHOT_MAX_ROWS = 2_000;
const SNAPSHOT_MAX_BLOCK_BYTES = 256 * 1024;
const SNAPSHOT_MAX_PAGE_BYTES = 512 * 1024;

const STATIC_FORBIDDEN = [
  /\{\{/,
  /\b(?:now|today|random|setseed|uuid|gen_random_uuid|nextval|currval|txid_current)\s*\(/i,
  /\b(?:current_date|current_time|current_timestamp|localtime|localtimestamp|current_setting|getvariable|version)\s*\(/i,
  /\bcurrent_(?:date|time|timestamp|user|role|schema|catalog)\b/i,
  /\b(?:duckdb_extensions|duckdb_settings|duckdb_databases|duckdb_tables|duckdb_views|duckdb_columns|duckdb_schemas|pragma_\w+)\b/i,
  /\b(?:install|load|attach|detach|copy|export|import|pragma|call|create|insert|update|delete|drop|alter)\b/i,
  /\b(?:begin|commit|rollback|set|reset|describe|explain|vacuum|checkpoint)\b/i,
  /\b(?:read_\w+|parquet_scan|json_scan|csv_scan|glob|http_get|sniff_csv)\s*\(/i,
  /['"](?:file|s3|https?|hf|gs|az):\/\//i,
  /'[^']*\.(?:csv|parquet|json|jsonl|ndjson|arrow|tsv|duckdb)'/i,
];

/** One page's complete snapshot set and its encoded size in bytes. */
export interface PageSnapshotPlan {
  readonly snapshots: PageQuerySnapshots;
  readonly bytes: number;
}

/**
 * Build-scoped snapshot plans: filled once before any page module loads, read
 * by the manifest (to skip warming DuckDB) and the page transform (to embed
 * the results in the page chunk). Dev builds leave it empty.
 */
export class QuerySnapshotStore {
  private readonly plans = new Map<string, PageSnapshotPlan>();
  private readonly registered = new Set<string>();
  private engine: Promise<NodeQueryEngine | null> | null = null;

  files(): string[] {
    return [...this.plans.keys()];
  }

  get(file: string): PageSnapshotPlan | undefined {
    return this.plans.get(file);
  }

  set(file: string, plan: PageSnapshotPlan): void {
    this.plans.set(file, plan);
  }

  /** True when `name ← file` is already loaded in the node engine. */
  isRegistered(name: string, file: string): boolean {
    return this.registered.has(`${name}\u0000${file}`);
  }

  rememberRegistered(name: string, file: string): void {
    this.registered.add(`${name}\u0000${file}`);
  }

  /** Opens the node engine on first qualifying page, never for a project without one. */
  async queryEngine(): Promise<NodeQueryEngine | null> {
    this.engine ??= openNodeQueryEngine().catch(() => null);
    const engine = await this.engine;
    if (engine === null) this.engine = null;
    return engine;
  }

  async close(): Promise<void> {
    const pending = this.engine;
    this.engine = null;
    if (!pending) return;
    const engine = await pending.catch(() => null);
    engine?.close();
  }
}

/**
 * Plans every buildable page's static query snapshots in one pass, after
 * data loaders have produced their cached outputs and before the manifest or
 * any page module loads. A page qualifies only when every one of its blocks
 * is a local-CSV, token-free, deterministic read within the row and byte
 * caps; anything else leaves the page on the live DuckDB path unchanged.
 *
 * @example
 * const store = new QuerySnapshotStore();
 * await prepareQuerySnapshots(context, store);
 */
export async function prepareQuerySnapshots(
  context: ProjectContext,
  store: QuerySnapshotStore,
): Promise<void> {
  if (context.isDevServer()) return;
  const { paths, getConfig, scanCache } = context;
  const config = await getConfig();
  for (const entry of context.pages()) {
    const blocks = pageSqlBlocks(paths.root, entry.file, scanCache.sqlBlocks);
    if (blocks.length === 0) continue;
    const tables = tablesForBlocks(blocks, {
      ...entry.sqlTables,
      ...config.sqlTables,
    });
    // eslint-disable-next-line react-doctor/async-await-in-loop
    const plan = await snapshotStaticBlocks(store, paths.root, blocks, tables);
    if (plan !== null) store.set(entry.file, plan);
  }
}

/**
 * Snapshots one page's blocks against its local CSV tables, or answers null
 * when any block is non-static, any table is not a local CSV, or a result
 * exceeds the row/byte caps.
 *
 * @example
 * const plan = await snapshotStaticBlocks(store, root, blocks, { orders: "data/orders.csv" });
 */
export async function snapshotStaticBlocks(
  store: QuerySnapshotStore,
  root: string,
  blocks: readonly SqlBlock[],
  tables: SqlTableMap,
): Promise<PageSnapshotPlan | null> {
  if (blocks.length === 0) return null;
  if (blocks.some((block) => block.aggregateOnly === true)) return null;
  if (!blocks.every(isStaticSql)) return null;
  const sources = resolveLocalCsvSources(root, tables);
  if (sources === null) return null;
  return snapshotPage(store, blocks, sources);
}

function isStaticSql(block: SqlBlock): boolean {
  return !STATIC_FORBIDDEN.some((pattern) => pattern.test(block.sql));
}

interface LocalSource {
  readonly name: string;
  readonly file: string;
}

/** Resolves every table to an on-disk CSV, or null if any is not a local CSV. */
function resolveLocalCsvSources(
  root: string,
  tables: SqlTableMap,
): LocalSource[] | null {
  const sources: LocalSource[] = [];
  for (const [name, source] of Object.entries(tables)) {
    if (!source.startsWith("data/") || !source.endsWith(".csv")) return null;
    const direct = resolve(root, source);
    const cached = resolve(root, ".biac/cache", source);
    let file: string | null = null;
    if (existsSync(direct)) file = direct;
    else if (existsSync(cached)) file = cached;
    if (file === null) return null;
    sources.push({ name, file });
  }
  return sources;
}

async function snapshotPage(
  store: QuerySnapshotStore,
  blocks: readonly SqlBlock[],
  sources: readonly LocalSource[],
): Promise<PageSnapshotPlan | null> {
  const engine = await store.queryEngine();
  if (engine === null) return null;
  try {
    for (const table of sources) {
      if (store.isRegistered(table.name, table.file)) continue;
      registerCsv(engine, table.name, table.file);
      store.rememberRegistered(table.name, table.file);
    }
    return snapshotBlocks(engine, blocks);
  } catch {
    return null;
  }
}

function registerCsv(
  engine: NodeQueryEngine,
  name: string,
  file: string,
): void {
  const identifier = `"${name.replaceAll('"', '""')}"`;
  const path = `'${file.replaceAll("'", "''")}'`;
  engine.rows(
    `CREATE OR REPLACE TABLE ${identifier} AS SELECT * FROM read_csv_auto(${path})`,
  );
}

function snapshotBlocks(
  engine: NodeQueryEngine,
  blocks: readonly SqlBlock[],
): PageSnapshotPlan | null {
  const snapshots: Record<string, SnapshotBlock> = {};
  let pageBytes = 0;
  for (const block of blocks) {
    const snapshot = snapshotBlock(engine, block);
    if (snapshot === null) return null;
    const bytes = Buffer.byteLength(JSON.stringify(snapshot.rows), "utf8");
    if (bytes > SNAPSHOT_MAX_BLOCK_BYTES) return null;
    pageBytes += bytes;
    if (pageBytes > SNAPSHOT_MAX_PAGE_BYTES) return null;
    snapshots[block.name] = snapshot;
  }
  return { snapshots, bytes: pageBytes };
}

function snapshotBlock(
  engine: NodeQueryEngine,
  block: SqlBlock,
): SnapshotBlock | null {
  const sql = block.sql.trim().replace(/;\s*$/, "");
  if (sql.length === 0) return null;
  let rows;
  try {
    rows = engine.rows(
      `SELECT * FROM (${sql}) AS __biac_snapshot LIMIT ${SNAPSHOT_MAX_ROWS + 1}`,
    );
  } catch {
    return null;
  }
  if (rows.length > SNAPSHOT_MAX_ROWS) return null;
  return {
    sql: block.sql,
    params: [],
    rows: encodeSnapshotRows(rows),
  };
}
