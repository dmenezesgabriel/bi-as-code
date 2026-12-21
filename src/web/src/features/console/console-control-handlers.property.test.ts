import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ConsoleState } from "@contract/agent";
import {
  CONSOLE_TOOLS,
  READ_CONSOLE_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  SET_CONSOLE_SQL_TOOL,
} from "@contract/page-controls";
import type { AgentBridgeHandlers } from "../agent/agent-bridge";
import {
  CANNED_RESULT,
  consoleUnder,
  pendingConsole,
} from "./console-controls.fixture";
import { consoleControlHandlers } from "./console-control-handlers";
import type { ConsoleSession } from "./types";

const answer = fc.oneof(
  fc.constant(CANNED_RESULT),
  fc.string({ minLength: 1 }).map((message) => new Error(message)),
);

async function invoke<T>(
  handlers: AgentBridgeHandlers,
  method: string,
  params: unknown = {},
): Promise<T> {
  const handler = handlers[method];
  if (handler === undefined) throw new Error(`missing handler ${method}`);
  return (await handler(params)) as T;
}

function handlersOver(controls: ConsoleSession): AgentBridgeHandlers {
  return consoleControlHandlers(() => controls);
}

describe("consoleControlHandlers — properties", () => {
  it("reads back the statement set_console_sql was given", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), async (sql) => {
        const { controls } = consoleUnder(CANNED_RESULT);
        const handlers = handlersOver(controls);

        const set = await invoke<ConsoleState>(
          handlers,
          SET_CONSOLE_SQL_TOOL.name,
          {
            sql,
          },
        );
        const read = await invoke<ConsoleState>(
          handlers,
          READ_CONSOLE_TOOL.name,
        );

        expect(read.sql).toBe(sql);
        expect(set.sql).toBe(sql);
      }),
    );
  });

  it("leaves rows or one error after run_console_query, never both", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), answer, async (sql, resolved) => {
        const { controls } = consoleUnder(resolved);
        const handlers = handlersOver(controls);
        await invoke(handlers, SET_CONSOLE_SQL_TOOL.name, { sql });

        const ran = await invoke<ConsoleState>(
          handlers,
          RUN_CONSOLE_QUERY_TOOL.name,
        );
        const read = await invoke<ConsoleState>(
          handlers,
          READ_CONSOLE_TOOL.name,
        );

        expect(read).toEqual(ran);
        if (resolved instanceof Error) {
          expect(ran).toMatchObject({
            status: "error",
            error: resolved.message,
          });
          expect(ran).not.toHaveProperty("rows");
          return;
        }
        expect(ran).toMatchObject({
          status: "rows",
          columns: resolved.columns,
          rows: resolved.rows,
        });
        expect(ran).not.toHaveProperty("error");
      }),
    );
  });

  it("never turns a refused statement into rows", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), async (sql) => {
        const { controls } = consoleUnder(
          new Error(
            `Refusing to run SQL ${JSON.stringify(sql)}; not read-only`,
          ),
        );
        const handlers = handlersOver(controls);
        await invoke(handlers, SET_CONSOLE_SQL_TOOL.name, { sql });

        const ran = await invoke<ConsoleState>(
          handlers,
          RUN_CONSOLE_QUERY_TOOL.name,
        );

        expect(ran.status).toBe("error");
        expect(ran).not.toHaveProperty("rows");
      }),
    );
  });

  it("executes one query however many runs overlap", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 8 }), (count) => {
        const { controls, statements } = pendingConsole();
        const handlers = handlersOver(controls);

        const runs = Array.from({ length: count }, () =>
          handlers[RUN_CONSOLE_QUERY_TOOL.name]?.({}),
        );

        expect(statements).toHaveLength(1);
        expect(new Set(runs).size).toBe(1);
      }),
    );
  });

  it("names the route in every console tool's error when none is mounted", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...CONSOLE_TOOLS), async (tool) => {
        const handlers = consoleControlHandlers(() => undefined);
        const params =
          tool.name === SET_CONSOLE_SQL_TOOL.name ? { sql: "select 1" } : {};
        await expect(invoke(handlers, tool.name, params)).rejects.toThrow(
          "/__biac/console/",
        );
      }),
    );
  });
});
