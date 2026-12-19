import { RUN_QUERY_DEFAULT_LIMIT, RUN_QUERY_MAX_LIMIT } from "@contract/agent";
import { singleReadOnlyStatement } from "./read-only-sql";

/** Validated `run_query` arguments: one read-only statement and its row limit. */
export interface ReadOnlyQuery {
  readonly sql: string;
  readonly limit: number;
}

/**
 * Parses untrusted `run_query` params into one read-only statement and an
 * in-range row limit (default {@link RUN_QUERY_DEFAULT_LIMIT}, max
 * {@link RUN_QUERY_MAX_LIMIT}). Throws naming the offending value and shape.
 *
 * @example
 * parseRunQueryParams({ sql: "select 1", limit: 50 }); // → { sql: "select 1", limit: 50 }
 */
export function parseRunQueryParams(params: unknown): ReadOnlyQuery {
  if (!isRecord(params)) {
    throw new Error(
      `Invalid run_query params ${JSON.stringify(params)}; expected { sql: string, limit?: number }`,
    );
  }
  if (typeof params.sql !== "string") {
    throw new Error(
      `Invalid run_query sql ${JSON.stringify(params.sql)}; expected a string`,
    );
  }
  return {
    sql: singleReadOnlyStatement(params.sql),
    limit: parseLimit(params.limit),
  };
}

function parseLimit(value: unknown): number {
  if (value === undefined) return RUN_QUERY_DEFAULT_LIMIT;
  if (isValidLimit(value)) return value;
  throw new Error(
    `Invalid run_query limit ${JSON.stringify(value)}; expected an integer from 1 to ${RUN_QUERY_MAX_LIMIT}`,
  );
}

function isValidLimit(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isInteger(value)) return false;
  return value >= 1 && value <= RUN_QUERY_MAX_LIMIT;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
