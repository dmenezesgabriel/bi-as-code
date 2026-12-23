import type {
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from "node:http";
import { isIPv4 } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Connect } from "vite";
import { z } from "zod";
import {
  RUN_QUERY_DEFAULT_LIMIT,
  RUN_QUERY_MAX_LIMIT,
  type RunQueryParams,
  type RunQueryResult,
} from "../contract/agent.js";
import {
  CONSOLE_TOOLS,
  PAGE_CONTROL_TOOLS,
  type PageControlInputSchema,
} from "../contract/page-controls.js";
import type { AgentBridge } from "./agent-bridge.js";
import { createThemeToolHandlers } from "./agent-theme.js";
import { errorCatalog } from "./error-catalog.js";
import type { ProjectContext } from "./project-context.js";
import { projectCatalog, type ProjectCatalog } from "./project-catalog.js";

const SERVER_INFO = { name: "biac-dev", version: "0.2.0" };

/**
 * Dev-only MCP endpoint at `/mcp`: stateless Streamable HTTP for a coding
 * agent on the same machine. Any request carrying an `Origin` header (even
 * the dev server's own) is refused because an MCP client is not a browser, so
 * the header only signals an unwanted browser caller. The socket remote
 * address and `Host` hostname must both be loopback, so binding the dev server
 * beyond loopback never exposes the endpoint.
 *
 * @example
 * server.middlewares.use("/mcp", mcpDevServer(context, bridge));
 */
export function mcpDevServer(
  context: ProjectContext,
  bridge: AgentBridge,
): Connect.NextHandleFunction {
  const catalog = projectCatalog(context);
  return (req, res, next) => {
    respondWithMcp(req, res, catalog, context, bridge).catch(next);
  };
}

interface McpRequest {
  headers: IncomingHttpHeaders;
  socket: { remoteAddress?: string };
}

/**
 * True only for a request from this machine's loopback interface: no `Origin`
 * header, a loopback socket address, and a loopback `Host` hostname.
 *
 * @example
 * isAllowedMcpRequest({ headers: { host: "localhost:5175" }, socket: { remoteAddress: "127.0.0.1" } }); // → true
 */
export function isAllowedMcpRequest(req: McpRequest): boolean {
  if (req.headers.origin !== undefined) return false;
  if (!isLoopbackAddress(req.socket.remoteAddress)) return false;
  const hostname = hostnameOf(req.headers.host);
  return hostname !== null && isLoopbackHostname(hostname);
}

function isLoopbackAddress(address: string | undefined): boolean {
  if (address === undefined) return false;
  const ipv4 = address.startsWith("::ffff:")
    ? address.slice("::ffff:".length)
    : address;
  return ipv4 === "::1" || (isIPv4(ipv4) && ipv4.startsWith("127."));
}

function hostnameOf(host: string | undefined): string | null {
  if (host === undefined) return null;
  const match = /^(\[[^\]]+\]|[^:]+)(?::\d+)?$/.exec(host);
  if (match === null) return null;
  return match[1]!.replace(/^\[|\]$/g, "").toLowerCase();
}

function isLoopbackHostname(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "::1") return true;
  return isIPv4(hostname) && hostname.startsWith("127.");
}

async function respondWithMcp(
  req: IncomingMessage,
  res: ServerResponse,
  catalog: ProjectCatalog,
  context: ProjectContext,
  bridge: AgentBridge,
): Promise<void> {
  if (!isAllowedMcpRequest(req)) {
    writeJsonRpcError(
      res,
      403,
      "MCP requests must come from loopback with no Origin header",
    );
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    writeJsonRpcError(
      res,
      405,
      "Method not allowed; use POST for Streamable HTTP",
    );
    return;
  }
  await serveMcpRequest(req, res, catalog, context, bridge);
}

async function serveMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  catalog: ProjectCatalog,
  context: ProjectContext,
  bridge: AgentBridge,
): Promise<void> {
  const server = createMcpServer(catalog, context, bridge);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await transport.handleRequest(req, res);
}

function createMcpServer(
  catalog: ProjectCatalog,
  context: ProjectContext,
  bridge: AgentBridge,
): McpServer {
  // Declaring `tools` makes the SDK install the tools/list handler now, so
  // tools are advertised as soon as registration completes.
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });
  registerPageTools(server, catalog);
  registerQueryTools(server, catalog);
  registerSourceTools(server, catalog);
  registerComponentTools(server, catalog);
  registerErrorTools(server, context);
  registerAgentTools(server, bridge);
  registerThemeTools(server, context, bridge);
  return server;
}

function registerPageTools(server: McpServer, catalog: ProjectCatalog): void {
  server.registerTool(
    "list_pages",
    {
      description: "List every project page with route, source file and title.",
    },
    async () => runJsonTool(() => catalog.listPages()),
  );
  server.registerTool(
    "read_page",
    {
      description:
        "Read a page's raw markdown source by its route from list_pages.",
      inputSchema: {
        route: z.string().describe('Page route, for example "/weekly-review"'),
      },
    },
    async ({ route }) => runTextTool(() => catalog.readPage(route)),
  );
}

function registerQueryTools(server: McpServer, catalog: ProjectCatalog): void {
  server.registerTool(
    "list_queries",
    {
      description:
        "List inline SQL blocks, query files and sql: tables in the project.",
    },
    async () => runJsonTool(() => catalog.listQueries()),
  );
  server.registerTool(
    "read_query",
    {
      description:
        "Read one query's SQL by inline block name or /queries/<path>; pass page to choose between equal inline names.",
      inputSchema: {
        name: z
          .string()
          .describe("Inline block name or /queries/<path> from list_queries"),
        page: z
          .string()
          .optional()
          .describe("Page route to disambiguate an inline block name"),
      },
    },
    async ({ name, page }) => runTextTool(() => catalog.readQuery(name, page)),
  );
}

function registerSourceTools(server: McpServer, catalog: ProjectCatalog): void {
  server.registerTool(
    "list_sources",
    {
      description:
        "List declared sources, sql: tables and data/ files in the project.",
    },
    async () => runJsonTool(() => catalog.listSources()),
  );
  server.registerTool(
    "read_source",
    {
      description:
        "Read a source or table definition, or a text data/ file; pass kind (and page for a page table) to disambiguate.",
      inputSchema: {
        name: z
          .string()
          .describe("Source, table or data/ file name from list_sources"),
        kind: z
          .enum(["source", "table", "file"])
          .optional()
          .describe("Kind to choose when the name matches more than one"),
        page: z
          .string()
          .optional()
          .describe("Page route to choose between page tables"),
      },
    },
    async ({ name, kind, page }) =>
      runTextTool(() => catalog.readSource(name, kind, page)),
  );
}

function registerComponentTools(
  server: McpServer,
  catalog: ProjectCatalog,
): void {
  server.registerTool(
    "list_components",
    {
      description:
        "List every project component with tag name, file, description and the attributes its front matter declares.",
    },
    async () => runJsonTool(() => catalog.listComponents()),
  );
  server.registerTool(
    "read_component",
    {
      description:
        "Read one project component's markdown source by its tag name from list_components.",
      inputSchema: {
        name: z.string().describe('Component tag name, for example "KpiCard"'),
      },
    },
    async ({ name }) => runTextTool(() => catalog.readComponent(name)),
  );
}

function registerErrorTools(server: McpServer, context: ProjectContext): void {
  server.registerTool(
    "get_errors",
    {
      description:
        "List every project error (config, translations, routes, page compiles, internal links and images) with file, message and position.",
    },
    async () => runJsonTool(() => errorCatalog(context)),
  );
}

function registerAgentTools(server: McpServer, bridge: AgentBridge): void {
  server.registerTool(
    "run_query",
    {
      description:
        "Run one read-only SELECT or WITH query against the open page's DuckDB runtime; returns columns, rows and whether the result was truncated at the limit.",
      inputSchema: {
        sql: z.string().describe("A single read-only SELECT or WITH statement"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(RUN_QUERY_MAX_LIMIT)
          .optional()
          .describe(
            `Maximum rows to return (default ${RUN_QUERY_DEFAULT_LIMIT}, max ${RUN_QUERY_MAX_LIMIT})`,
          ),
      },
    },
    async ({ sql, limit }) =>
      runJsonTool(() =>
        bridge.request<RunQueryResult>("run_query", {
          sql,
          limit,
        } satisfies RunQueryParams),
      ),
  );
  registerPageControlTools(server, bridge);
}

function registerThemeTools(
  server: McpServer,
  context: ProjectContext,
  bridge: AgentBridge,
): void {
  const tools = createThemeToolHandlers(
    () => context.getConfig(),
    bridge,
    context.paths.configFile,
  );
  server.registerTool(
    "get_theme",
    {
      description:
        "Read the configured theme and brand, the open page's resolved mode, the effective preview brand and computed token values.",
    },
    async () => runJsonTool(() => tools.getTheme()),
  );
  server.registerTool(
    "set_theme",
    {
      description:
        "Preview a validated runtime theme change on the open page: mode (light or dark) and/or a partial brand patch merged over the current preview. Does not write biac.config.ts or stored preferences.",
      inputSchema: {
        mode: z
          .enum(["light", "dark"])
          .optional()
          .describe("Runtime mode to preview on the open page"),
        brand: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "Partial brand patch; objects merge recursively, arrays and scalars replace",
          ),
      },
    },
    async (params) => runJsonTool(() => tools.setTheme(params)),
  );
  server.registerTool(
    "write_theme_to_config",
    {
      description:
        "Persist a validated mode and/or partial brand patch to biac.config.ts, merging brand over the disk config and preserving comments and unrelated keys; the dev server reloads open pages.",
      inputSchema: {
        mode: z
          .enum(["light", "dark"])
          .optional()
          .describe("Config theme mode to persist"),
        brand: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "Partial brand patch; objects merge recursively, arrays and scalars replace",
          ),
      },
    },
    async (params) => runJsonTool(() => tools.writeThemeToConfig(params)),
  );
}

function registerPageControlTools(
  server: McpServer,
  bridge: AgentBridge,
): void {
  // The console's tools are advertised with the page's: the server cannot
  // know which route a tab has open, so they answer with an error naming the
  // route while no console is mounted.
  for (const tool of [...PAGE_CONTROL_TOOLS, ...CONSOLE_TOOLS]) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: zodShape(tool.inputSchema),
      },
      async (params) => runJsonTool(() => bridge.request(tool.name, params)),
    );
  }
}

function zodShape(schema: PageControlInputSchema): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {};
  for (const [name, property] of Object.entries(schema.properties)) {
    const field = z.string().describe(property.description);
    shape[name] = schema.required.includes(name) ? field : field.optional();
  }
  return shape;
}

type ToolResult = {
  content: [{ type: "text"; text: string }];
  isError?: boolean;
};

async function runJsonTool(run: () => Promise<unknown>): Promise<ToolResult> {
  return runTextTool(async () => JSON.stringify(await run(), null, 2));
}

async function runTextTool(run: () => Promise<string>): Promise<ToolResult> {
  try {
    return { content: [{ type: "text", text: await run() }] };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: "text", text: errorMessage(error) }],
    };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function writeJsonRpcError(
  res: ServerResponse,
  status: number,
  message: string,
): void {
  res.writeHead(status, { "Content-Type": "application/json" }).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message },
      id: null,
    }),
  );
}
