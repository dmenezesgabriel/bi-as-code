import {
  READ_CONSOLE_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  SET_CONSOLE_SQL_TOOL,
} from "@contract/page-controls";
import type { WebMcpTool } from "../webmcp/webmcp-context";
import {
  readConsoleControls,
  requireConsoleControls,
} from "./console-controls-registry";
import { setConsoleStatement } from "./console-tool-actions";
import type { ConsoleControlsReader } from "./types";

/**
 * The WebMCP tools for the mounted query console. They read and drive the
 * same statement, run and result the editor and the pane show, so a call
 * equals the paste and the Run that reach the same state.
 *
 * @example
 * registerWebMcpTools(getWebMcpContext(), consoleWebMcpTools());
 * await toolNamed(tools, "set_console_sql").execute({ sql: "select 1" });
 */
export function consoleWebMcpTools(
  read: ConsoleControlsReader = readConsoleControls,
): readonly WebMcpTool[] {
  return [
    {
      ...SET_CONSOLE_SQL_TOOL,
      execute: (input) =>
        setConsoleStatement(requireConsoleControls(read), input),
    },
    {
      ...RUN_CONSOLE_QUERY_TOOL,
      execute: () => requireConsoleControls(read).run(),
    },
    {
      ...READ_CONSOLE_TOOL,
      execute: () => requireConsoleControls(read).read(),
    },
  ];
}
