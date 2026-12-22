import { SET_CONSOLE_SQL_TOOL } from "@contract/page-controls";
import type { AgentBridgeHandlers } from "../agent/agent-bridge";
import { consoleControlHandlers } from "./console-control-handlers";
import type { ConsoleSession } from "./types";

export { invokeBridge as invoke } from "../agent/agent-bridge.fixture";

/**
 * The console's agent handlers over one mounted console, or over none.
 *
 * @example
 * const handlers = handlersOver(consoleUnder(CANNED_RESULT).controls);
 */
export function handlersOver(
  controls: ConsoleSession | undefined,
): AgentBridgeHandlers {
  return consoleControlHandlers(() => controls);
}

/**
 * Params that satisfy `tool`, for a surface test that only has to reach the
 * console rather than exercise each field.
 *
 * @example
 * toolParams(SET_CONSOLE_SQL_TOOL); // → { sql: "select 1" }
 */
export function toolParams(tool: {
  readonly name: string;
}): Record<string, unknown> {
  return tool.name === SET_CONSOLE_SQL_TOOL.name ? { sql: "select 1" } : {};
}
