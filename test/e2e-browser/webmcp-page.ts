import type { Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

/** The official WebMCP polyfill a browser without the API borrows. */
export const POLYFILL_PATH = fileURLToPath(
  new URL(
    "../../node_modules/@w3c/webmcp-polyfill/dist/polyfill.js",
    import.meta.url,
  ),
);

export interface WebMcpToolInfo {
  readonly name: string;
  readonly description: string;
}

/** Every tool the open page registered, in registration order. */
export async function webMcpTools(
  page: Page,
): Promise<readonly WebMcpToolInfo[]> {
  return page.evaluate(async () => {
    interface Context {
      getTools(): Promise<{ name: string; description: string }[]>;
    }
    const context = (document as unknown as { modelContext?: Context })
      .modelContext;
    if (context === undefined) throw new Error("WebMCP context is missing");
    return (await context.getTools()).map(({ name, description }) => ({
      name,
      description,
    }));
  });
}

export async function webMcpToolNames(page: Page): Promise<string[]> {
  return (await webMcpTools(page)).map((tool) => tool.name).sort();
}

/** Calls one tool through the context, parsing the JSON text it answers with. */
export async function callTool(
  page: Page,
  name: string,
  input: Readonly<Record<string, unknown>> = {},
): Promise<unknown> {
  return page.evaluate(
    async ({ toolName, toolInput }) => {
      interface Tool {
        name: string;
      }
      interface Context {
        getTools(): Promise<Tool[]>;
        executeTool(
          tool: Tool,
          input?: Readonly<Record<string, unknown>>,
        ): Promise<unknown>;
      }
      const context = (document as unknown as { modelContext?: Context })
        .modelContext;
      if (context === undefined) throw new Error("WebMCP context is missing");
      const tool = (await context.getTools()).find(
        (candidate) => candidate.name === toolName,
      );
      if (tool === undefined)
        throw new Error(`WebMCP tool ${toolName} missing`);
      const raw = await context.executeTool(tool, toolInput);
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    },
    { toolName: name, toolInput: input },
  );
}

export async function callToolRejects(
  page: Page,
  name: string,
  input: Readonly<Record<string, unknown>>,
): Promise<boolean> {
  try {
    await callTool(page, name, input);
    return false;
  } catch {
    return true;
  }
}
