import { describe, expect, it } from "vitest";
import type { ConsoleState } from "@contract/agent";
import {
  CONSOLE_TOOLS,
  READ_CONSOLE_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  SET_CONSOLE_SQL_TOOL,
} from "@contract/page-controls";
import type { AgentBridgeHandlers } from "../agent/agent-bridge";
import { CANNED_RESULT, consoleUnder } from "./console-controls.fixture";
import { consoleControlHandlers } from "./console-control-handlers";

function handlersOver(controls: ReturnType<typeof consoleUnder>["controls"]) {
  return consoleControlHandlers(() => controls);
}

async function invoke<T>(
  handlers: AgentBridgeHandlers,
  method: string,
  params: unknown = {},
): Promise<T> {
  const handler = handlers[method];
  if (handler === undefined) throw new Error(`missing handler ${method}`);
  return (await handler(params)) as T;
}

describe("consoleControlHandlers", () => {
  it("registers a handler for every console tool the contract defines", () => {
    // Arrange
    const handlers = consoleControlHandlers(() => undefined);

    // Assert
    expect(Object.keys(handlers).sort()).toEqual(
      CONSOLE_TOOLS.map((tool) => tool.name).sort(),
    );
  });

  it("writes a statement into the console's editor and answers its state", async () => {
    // Arrange
    const { controls, editor } = consoleUnder(CANNED_RESULT);

    // Act
    const state = await invoke<ConsoleState>(
      handlersOver(controls),
      SET_CONSOLE_SQL_TOOL.name,
      { sql: "select n from orders" },
    );

    // Assert
    expect(editor.written).toEqual(["select n from orders"]);
    expect(state).toEqual({
      sql: "select n from orders",
      tables: ["orders"],
      status: "empty",
    });
  });

  it("runs the console's statement and leaves its rows where read_console finds them", async () => {
    // Arrange
    const { controls, engine } = consoleUnder(CANNED_RESULT);
    const handlers = handlersOver(controls);
    await invoke(handlers, SET_CONSOLE_SQL_TOOL.name, {
      sql: "select n from orders",
    });

    // Act
    const ran = await invoke<ConsoleState>(
      handlers,
      RUN_CONSOLE_QUERY_TOOL.name,
    );
    const read = await invoke<ConsoleState>(handlers, READ_CONSOLE_TOOL.name);

    // Assert
    expect(engine.statements).toEqual(["select n from orders"]);
    expect(ran).toMatchObject({ status: "rows", rows: [{ n: 1 }] });
    expect(read).toEqual(ran);
  });

  it("reports an engine failure as one error, with no rows beside it", async () => {
    // Arrange
    const { controls } = consoleUnder(
      new Error("Catalog Error: Table with name nowhere does not exist"),
    );
    const handlers = handlersOver(controls);
    await invoke(handlers, SET_CONSOLE_SQL_TOOL.name, {
      sql: "select * from nowhere",
    });

    // Act
    const ran = await invoke<ConsoleState>(
      handlers,
      RUN_CONSOLE_QUERY_TOOL.name,
    );

    // Assert
    expect(ran).toMatchObject({
      status: "error",
      error: "Catalog Error: Table with name nowhere does not exist",
    });
    expect(ran).not.toHaveProperty("rows");
  });

  it("refuses params naming a field the tool does not declare", async () => {
    // Arrange
    const { controls } = consoleUnder(CANNED_RESULT);

    // Act / Assert
    await expect(
      invoke(handlersOver(controls), SET_CONSOLE_SQL_TOOL.name, {
        SQL: "select 1",
      }),
    ).rejects.toThrow(/set_console_sql.*"SQL"/);
  });

  it("names the route that mounts a console when none is mounted", async () => {
    // Arrange
    const handlers = consoleControlHandlers(() => undefined);

    // Act / Assert
    for (const tool of CONSOLE_TOOLS) {
      await expect(
        invoke(
          handlers,
          tool.name,
          tool.name === SET_CONSOLE_SQL_TOOL.name ? { sql: "select 1" } : {},
        ),
      ).rejects.toThrow("/__biac/console/");
    }
  });
});
