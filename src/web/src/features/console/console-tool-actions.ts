import type { ConsoleState } from "@contract/agent";
import {
  SET_CONSOLE_SQL_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import type { ConsoleSession } from "./types";

/**
 * Applies `set_console_sql` params through the console's own setter, so a
 * tool call and a paste over the editor take one path. The statement is not
 * validated here: a write that is not read-only is refused by the run, which
 * names the statement, exactly as the Run button does.
 *
 * @example
 * setConsoleStatement(controls, { sql: "select 1" });
 */
export function setConsoleStatement(
  controls: ConsoleSession,
  params: unknown,
): ConsoleState {
  const { sql } = parsePageControlParams(SET_CONSOLE_SQL_TOOL, params);
  return controls.setStatement(sql);
}
