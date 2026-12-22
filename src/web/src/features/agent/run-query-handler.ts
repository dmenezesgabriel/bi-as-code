import type { RunQueryResult } from "@contract/agent";
import type { DuckDbService } from "../data/data-service";
import { runLimitedQuery } from "../data/limited-query";
import { parseRunQueryParams } from "./run-query-params";

/** Supplies the page's DuckDB service, possibly after its runtime boots. */
export type RunQueryServiceProvider = () =>
  DuckDbService | Promise<DuckDbService>;

/** Browser handler for the `run_query` agent bridge method. */
export type RunQueryHandler = (params: unknown) => Promise<RunQueryResult>;

/**
 * Builds the browser-side `run_query` handler: validates one read-only
 * statement and limit, then runs it through the capped read-only runner the
 * query console's own surface calls.
 *
 * @example
 * const handler = runQueryHandler(() => sharedDuckDbService(config.sources));
 * await handler({ sql: "select 1 as n" }); // → { columns: ["n"], rows: [{ n: 1 }], truncated: false }
 */
export function runQueryHandler(
  provideService: RunQueryServiceProvider,
): RunQueryHandler {
  return async (params: unknown): Promise<RunQueryResult> => {
    const query = parseRunQueryParams(params);
    return runLimitedQuery(await provideService(), query);
  };
}
