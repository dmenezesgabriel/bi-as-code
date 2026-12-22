import {
  READ_CONSOLE_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  SET_CONSOLE_SQL_TOOL,
} from "@contract/page-controls";
import type { AgentBridgeHandlers } from "../agent/agent-bridge";
import {
  readConsoleControls,
  requireConsoleControls,
} from "./console-controls-registry";
import { setConsoleStatement } from "./console-tool-actions";
import type { ConsoleControlsReader } from "./types";

/**
 * Browser handlers for the console's agent methods: the statement the
 * editor holds, its run and its result, all through the mounted console
 * itself so an agent and a reader watch one screen.
 *
 * @example
 * installAgentBridge(hot, { ...pageControlHandlers(), ...consoleControlHandlers() });
 */
export function consoleControlHandlers(
  read: ConsoleControlsReader = readConsoleControls,
): AgentBridgeHandlers {
  return {
    [SET_CONSOLE_SQL_TOOL.name]: (params) =>
      setConsoleStatement(requireConsoleControls(read), params),
    [RUN_CONSOLE_QUERY_TOOL.name]: () => requireConsoleControls(read).run(),
    [READ_CONSOLE_TOOL.name]: () => requireConsoleControls(read).read(),
  };
}
