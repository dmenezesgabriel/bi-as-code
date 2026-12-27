import type { RunQueryResult } from "@contract/agent";
import type { DuckDbService } from "./data-service";

/** A statement already validated as one read-only query, with its row limit. */
export interface ReadOnlyQuery {
  readonly sql: string;
  readonly limit: number;
}

/**
 * Runs one validated read-only query through the project's DuckDB and answers
 * with its columns, at most `limit` plain rows and whether the engine held
 * more. Asks the engine for `limit + 1` rows so truncation costs no second
 * count query.
 *
 * @example
 * await runLimitedQuery(db, { sql: "select 1 as n", limit: 100 });
 * // → { columns: ["n"], rows: [{ n: 1 }], truncated: false }
 */
export async function runLimitedQuery(
  db: DuckDbService,
  { sql, limit }: ReadOnlyQuery,
): Promise<RunQueryResult> {
  const table = await db.query(limitedQuery(sql, limit + 1));
  // Arrow is only needed to decode the rows of a query that actually ran; a
  // dynamic import keeps its dev prebundle off pages that never call it.
  const { toRows } = await import("./to-rows");
  const rows = toRows(table);
  return {
    columns: table.schema.fields.map((field) => field.name),
    rows: rows.slice(0, limit),
    truncated: rows.length > limit,
  };
}

/**
 * Wraps a validated statement in a subquery capped at `rowLimit` rows. The
 * closing parenthesis starts on a new line so a trailing `--` comment in the
 * statement cannot swallow it.
 */
function limitedQuery(statement: string, rowLimit: number): string {
  return `select * from (\n${statement}\n) as __biac_limited_query limit ${rowLimit}`;
}
