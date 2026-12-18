import type {
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from "node:http";
import { isIPv4 } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Connect } from "vite";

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
 * server.middlewares.use("/mcp", mcpDevServer());
 */
export function mcpDevServer(): Connect.NextHandleFunction {
  return (req, res, next) => {
    respondWithMcp(req, res).catch(next);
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
  await serveMcpRequest(req, res);
}

async function serveMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const server = createMcpServer();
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

function createMcpServer(): McpServer {
  // Declaring `tools` makes the SDK install the tools/list handler now, so an
  // empty tool list is advertised before any tool is registered.
  return new McpServer(SERVER_INFO, { capabilities: { tools: {} } });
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
