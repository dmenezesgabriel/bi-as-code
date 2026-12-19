import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/**
 * Connects a real MCP client to a dev server's `/mcp` endpoint over
 * Streamable HTTP.
 *
 * @example
 * const client = await connectMcpClient("http://localhost:5175");
 * await client.listTools();
 * await client.close();
 */
export async function connectMcpClient(baseUrl: string): Promise<Client> {
  const normalized = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const client = new Client({ name: "biac-test", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL("mcp", normalized),
  );
  await client.connect(transport);
  return client;
}

/** A connected dev MCP client, as returned by {@link connectMcpClient}. */
export type McpClient = Client;

/**
 * Calls one MCP tool and parses its JSON text result, throwing when the tool
 * reports an error.
 *
 * @example
 * const theme = await callJson<AgentThemeResult>(client, "get_theme");
 */
export async function callJson<T>(
  client: McpClient,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const result = await client.callTool({ name, arguments: args });
  const text = toolText(result);
  if (result.isError === true) throw new Error(`${name} failed: ${text}`);
  return JSON.parse(text) as T;
}

/**
 * Calls one MCP tool expected to fail and returns its error text.
 *
 * @example
 * const message = await callError(client, "set_theme", { mode: "system" });
 */
export async function callError(
  client: McpClient,
  name: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  const result = await client.callTool({ name, arguments: args });
  const text = toolText(result);
  if (result.isError !== true) {
    throw new Error(`Expected ${name} to fail, got ${text}`);
  }
  return text;
}

/** The text block of an MCP tool result, or a failure naming the content. */
export function toolText(
  result: Awaited<ReturnType<Client["callTool"]>>,
): string {
  const content = (result as { content?: unknown }).content;
  const first = Array.isArray(content) ? content[0] : undefined;
  if (!isTextBlock(first)) {
    throw new Error(
      `Expected text tool content, got ${JSON.stringify(content)}`,
    );
  }
  return first.text;
}

function isTextBlock(value: unknown): value is { type: "text"; text: string } {
  if (typeof value !== "object" || value === null) return false;
  const block = value as { type?: unknown; text?: unknown };
  return block.type === "text" && typeof block.text === "string";
}
