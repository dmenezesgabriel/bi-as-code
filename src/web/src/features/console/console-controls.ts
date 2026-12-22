import type { ConsoleResultState, ConsoleState } from "@contract/agent";
import { DataError } from "../data/types";
import type { ConsoleControlDeps, ConsoleSession } from "./types";

/**
 * The query console's state machine: the statement its editor holds, the one
 * result the pane shows and the one run in flight. It keeps no React state,
 * so the page, the dev MCP handler and the WebMCP tool read one snapshot, and
 * a run any of them starts is the run the others see. A run replaces the
 * whole result, so rows and an error never share the pane.
 *
 * A statement write that repeats the statement already held is ignored, and
 * that is what keeps the editor from being written back to itself when the
 * editor reports the reader's own typing.
 *
 * @example
 * const controls = createConsoleControls({ tables, runStatement, writeStatement });
 * controls.setStatement("select 1");
 * await controls.run(); // → { sql: "select 1", tables, status: "rows", columns, rows, truncated }
 */
export function createConsoleControls({
  tables,
  runStatement,
  writeStatement,
}: ConsoleControlDeps): ConsoleSession {
  const listeners = new Set<() => void>();
  let sql = "";
  let result: ConsoleResultState = { status: "empty" };
  let inFlight: Promise<ConsoleState> | undefined;
  let runningSql: string | undefined;
  let snapshot: ConsoleState = stateOf(sql, tables, result);

  function publish(): ConsoleState {
    snapshot = stateOf(sql, tables, result);
    for (const listener of listeners) listener();
    return snapshot;
  }

  function setStatement(statement: string): ConsoleState {
    if (statement === sql) return snapshot;
    sql = statement;
    writeStatement(statement);
    return publish();
  }

  function run(): Promise<ConsoleState> {
    if (inFlight !== undefined) {
      // The same statement answers with the run already going; a changed one
      // gets the state as it stands, so no caller reads rows beside a
      // statement that did not produce them.
      return runningSql === sql ? inFlight : Promise.resolve(snapshot);
    }
    const statement = sql;
    runningSql = statement;
    result = { status: "running" };
    publish();
    inFlight = settle(statement);
    return inFlight;
  }

  async function settle(statement: string): Promise<ConsoleState> {
    try {
      const answer = await runStatement(statement);
      result = {
        status: "rows",
        columns: answer.columns,
        rows: answer.rows,
        truncated: answer.truncated,
      };
    } catch (error) {
      result = { status: "error", error: failureMessage(error) };
    } finally {
      inFlight = undefined;
      runningSql = undefined;
    }
    return publish();
  }

  return {
    read: () => snapshot,
    setStatement,
    run,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Pairs the editor's statement with the result beneath it. */
function stateOf(
  sql: string,
  tables: readonly string[],
  result: ConsoleResultState,
): ConsoleState {
  return { sql, tables, ...result };
}

/**
 * The failure a reader sees: the engine's own words, not `DataError`'s
 * wrapper, which repeats the statement the editor already holds and prefixes
 * the engine's message with "Error:". A refused statement arrives as a plain
 * `Error` whose message already names it, so it passes through untouched.
 */
function failureMessage(error: unknown): string {
  const failure = error instanceof DataError ? error.cause : error;
  return failure instanceof Error ? failure.message : String(failure);
}
