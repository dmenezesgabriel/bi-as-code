import type { DuckDbService } from "../data/data-service";
import type { InterpolatedQuery } from "./interpolate";
import { attributedToQueryFile } from "./query-file-source";
import type { QueryResult } from "./types";

/**
 * The page's table registration, settled rather than rejected: the promise
 * is stored and every block and filtered consumer reads it, possibly long
 * after it settled, so a rejection would be unhandled.
 */
export type RegistrationOutcome =
  { readonly ok: true } | { readonly ok: false; readonly error: unknown };

/**
 * Runs block `name`'s interpolated query to a `QueryResult`, awaiting the
 * page's table registration first — the registry's own block loop and the
 * filtered consumers (`useFilteredQueryRows`) share it. Never rejects:
 * callers `void` it and a rejection would be unobserved. Every failure
 * becomes an `error` result — or a discarded one when aborted — named by
 * its query file when the block is one.
 *
 * @example
 * const result = await runBlock(db, registered, "orders", interpolated["orders"], signal);
 */
export async function runBlock(
  db: DuckDbService,
  registered: Promise<RegistrationOutcome>,
  name: string,
  interpolated: InterpolatedQuery,
  signal: AbortSignal,
): Promise<QueryResult> {
  return attributedToQueryFile(
    name,
    await resultOf(db, registered, interpolated, signal),
  );
}

async function resultOf(
  db: DuckDbService,
  registered: Promise<RegistrationOutcome>,
  interpolated: InterpolatedQuery,
  signal: AbortSignal,
): Promise<QueryResult> {
  if (interpolated.errors.length > 0) {
    return { status: "error", message: interpolated.errors.join("; ") };
  }
  try {
    const registration = await registered;
    if (!registration.ok) {
      return { status: "error", message: messageOf(registration.error) };
    }
    if (signal.aborted) return { status: "loading" };
    const rows = await db.queryRows(interpolated.sql, interpolated.params, {
      signal,
    });
    return { status: "success", rows };
  } catch (cause) {
    if (signal.aborted) return { status: "loading" };
    return { status: "error", message: messageOf(cause) };
  }
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
