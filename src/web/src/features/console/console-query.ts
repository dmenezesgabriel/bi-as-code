import type { RunQueryResult } from "@contract/agent";
import { parseRunQueryParams } from "../agent/run-query-params";
import type { DuckDbService } from "../data/data-service";
import { runLimitedQuery } from "../data/limited-query";
import { DataError } from "../data/types";

/**
 * Runs one statement a reader typed in the query console: validated as a
 * single read-only statement, then run through the same capped read-only
 * runner the agent's `run_query` calls. A statement that is not read-only is
 * refused before the engine sees it; a failing query throws a `DataError`
 * naming the statement rather than the capped subquery around it.
 *
 * @example
 * await runConsoleQuery("select region, n from orders", db);
 * // → { columns: ["region", "n"], rows: [...], truncated: false }
 */
export async function runConsoleQuery(
  statement: string,
  db: DuckDbService,
): Promise<RunQueryResult> {
  const query = parseRunQueryParams({ sql: statement });
  try {
    return await runLimitedQuery(db, query);
  } catch (cause) {
    throw statementFailure(query.sql, cause);
  }
}

/**
 * Names the statement the reader typed instead of the capped subquery the
 * runner wrapped it in: that wrapper is a truncation detail, not something a
 * person reading the console's error area can act on. The engine's own words
 * survive as the cause.
 */
function statementFailure(statement: string, cause: unknown): DataError {
  return new DataError({
    operation: "query",
    detail: statement,
    cause: cause instanceof DataError ? cause.cause : cause,
  });
}
