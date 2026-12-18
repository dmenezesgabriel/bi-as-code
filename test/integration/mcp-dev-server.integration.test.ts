import { request } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { registerDevServerLifecycle } from "../lib/dev-server-suite.js";
import {
  listenPagesServer,
  makePagesServer,
} from "../lib/pages-vite-server.js";
import { makeTempProject, writeProjectFile } from "../lib/temp-project.js";

registerDevServerLifecycle();

const INITIALIZE_BODY = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "biac-probe", version: "0.0.0" },
  },
});

interface McpSite {
  url: string;
}

async function startSite(): Promise<McpSite> {
  const root = makeTempProject("biac-mcp-");
  writeProjectFile(root, "pages/index.md", "# Home\n");
  const dev = await makePagesServer(root);
  const listener = await listenPagesServer(dev);
  return { url: listener.url };
}

function postMcp(
  url: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${url}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: INITIALIZE_BODY,
  });
}

/** `fetch` forbids overriding Host, so a spoofed Host goes over `node:http`. */
function statusWithHost(baseUrl: string, host: string): Promise<number> {
  const url = new URL(`${baseUrl}/mcp`);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: "POST",
        headers: {
          Host: host,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "Content-Length": Buffer.byteLength(INITIALIZE_BODY),
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.on("error", reject);
    req.end(INITIALIZE_BODY);
  });
}

describe("biac dev MCP endpoint", () => {
  it("initializes over Streamable HTTP and lists an empty tool set", async () => {
    const site = await startSite();
    const client = new Client({ name: "biac-test", version: "0.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${site.url}/mcp`),
    );

    await client.connect(transport);
    const tools = await client.listTools();
    await client.close();

    expect(tools.tools).toEqual([]);
  });

  it.each([
    ["the dev server's own origin", (site: McpSite) => site.url],
    ["a foreign site", () => "https://evil.example"],
    ["an opaque origin", () => "null"],
  ])("refuses an Origin header from %s with 403", async (_label, originFor) => {
    const site = await startSite();

    const res = await postMcp(site.url, { Origin: originFor(site) });

    expect(res.status).toBe(403);
  });

  it("refuses a non-loopback Host header with 403", async () => {
    const site = await startSite();

    const status = await statusWithHost(site.url, "evil.example");

    expect(status).toBe(403);
  });
});
