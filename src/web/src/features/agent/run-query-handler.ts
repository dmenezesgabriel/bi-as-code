import type { RunQueryResult } from "@contract/agent";
import type { DuckDbService } from "../data/data-service";
import { toRows } from "../data/to-rows";
import { parseRunQueryParams } from "./run-query-params";

/** Supplies the page's DuckDB service, possibly after its runtime boots. */
export type RunQueryServiceProvider = () =>
  DuckDbService | Promise<DuckDbService>;

/** Browser handler for the `run_query` agent bridge method. */
export type RunQueryHandler = (params: unknown) => Promise<RunQueryResult>;

/**
 * Builds the browser-side `run_query` handler: validates one read-only
 * statement and limit, wraps the query to fetch limit + 1 rows, and returns
 * the Arrow schema's columns with plain rows and a truncation flag.
 *
 * @example
 * const handler = runQueryHandler(() => sharedDuckDbService(config.sources));
 * await handler({ sql: "select 1 as n" }); // → { columns: ["n"], rows: [{ n: 1 }], truncated: false }
 */
export function runQueryHandler(
  provideService: RunQueryServiceProvider,
): RunQueryHandler {
  return async (params: unknown): Promise<RunQueryResult> => {
    const { sql, limit } = parseRunQueryParams(params);
    const db = await provideService();
    const table = await db.query(limitedQuery(sql, limit + 1));
    const rows = toRows(table);
    return {
      columns: table.schema.fields.map((field) => field.name),
      rows: rows.slice(0, limit),
      truncated: rows.length > limit,
    };
  };
}

/**
 * Wraps a validated statement in a subquery capped at `rowLimit` rows. The
 * closing parenthesis starts on a new line so a trailing `--` comment in the
 * statement cannot swallow it.
 */
function limitedQuery(statement: string, rowLimit: number): string {
  return `select * from (\n${statement}\n) as __biac_agent_query limit ${rowLimit}`;
}
