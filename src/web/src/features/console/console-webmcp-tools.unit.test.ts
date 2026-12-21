import { describe, expect, it } from "vitest";
import type { ConsoleState } from "@contract/agent";
import {
  READ_CONSOLE_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  SET_CONSOLE_SQL_TOOL,
} from "@contract/page-controls";
import { CANNED_RESULT, consoleUnder } from "./console-controls.fixture";
import { consoleWebMcpTools } from "./console-webmcp-tools";
import { toolNamed } from "../webmcp/webmcp.fixture";

function toolsOver(controls: ReturnType<typeof consoleUnder>["controls"]) {
  return consoleWebMcpTools(() => controls);
}

describe("consoleWebMcpTools", () => {
  it("serves the shared console definitions the dev MCP advertises", () => {
    // Arrange / Act
    const tools = consoleWebMcpTools(() => undefined);

    // Assert
    expect(tools.map((tool) => tool.name)).toEqual([
      "set_console_sql",
      "run_console_query",
      "read_console",
    ]);
    expect(tools[0]).toMatchObject(SET_CONSOLE_SQL_TOOL);
    expect(tools[1]).toMatchObject(RUN_CONSOLE_QUERY_TOOL);
    expect(tools[2]).toMatchObject(READ_CONSOLE_TOOL);
  });

  it("writes a statement into the console's editor through the tool", async () => {
    // Arrange
    const { controls, editor } = consoleUnder(CANNED_RESULT);

    // Act
    const state = (await toolNamed(
      toolsOver(controls),
      SET_CONSOLE_SQL_TOOL.name,
    ).execute({ sql: "select n from orders" })) as ConsoleState;

    // Assert
    expect(editor.written).toEqual(["select n from orders"]);
    expect(state).toMatchObject({
      sql: "select n from orders",
      status: "empty",
    });
  });

  it("runs and reads the console through the tools", async () => {
    // Arrange
    const { controls, engine } = consoleUnder(CANNED_RESULT);
    const tools = toolsOver(controls);
    await toolNamed(tools, SET_CONSOLE_SQL_TOOL.name).execute({
      sql: "select n from orders",
    });

    // Act
    const ran = (await toolNamed(tools, RUN_CONSOLE_QUERY_TOOL.name).execute(
      {},
    )) as ConsoleState;
    const read = toolNamed(tools, READ_CONSOLE_TOOL.name).execute(
      {},
    ) as ConsoleState;

    // Assert
    expect(engine.statements).toEqual(["select n from orders"]);
    expect(ran).toMatchObject({ status: "rows", rows: [{ n: 1 }] });
    expect(read).toEqual(ran);
  });

  it("refuses params naming a field the tool does not declare", async () => {
    // Arrange
    const { controls } = consoleUnder(CANNED_RESULT);

    // Act / Assert
    expect(() =>
      toolNamed(toolsOver(controls), SET_CONSOLE_SQL_TOOL.name).execute({
        SQL: "select 1",
      }),
    ).toThrow(/set_console_sql.*"SQL"/);
  });

  it("names the route that mounts a console when none is mounted", async () => {
    // Arrange
    const tools = consoleWebMcpTools(() => undefined);

    // Act / Assert
    expect(() =>
      toolNamed(tools, SET_CONSOLE_SQL_TOOL.name).execute({ sql: "select 1" }),
    ).toThrow("/__biac/console/");
    expect(() =>
      toolNamed(tools, RUN_CONSOLE_QUERY_TOOL.name).execute({}),
    ).toThrow("/__biac/console/");
    expect(() => toolNamed(tools, READ_CONSOLE_TOOL.name).execute({})).toThrow(
      "/__biac/console/",
    );
  });
});
