import { request } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { registerDevServerLifecycle } from "../lib/dev-server-suite.js";
import {
  listenPagesServer,
  makePagesServer,
} from "../lib/pages-vite-server.js";
import {
  makeTempProject,
  writeProjectFile,
  writeProjectFiles,
} from "../lib/temp-project.js";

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
  root: string;
}

const CATALOG_FILES: Record<string, string> = {
  "biac.config.ts": `export default {
    sql: { channels: "data/channels.csv" },
    sources: { warehouse: { url: "data/warehouse.duckdb" } }
  };\n`,
  "pages/index.md": "# Home\n",
  "pages/weekly.md":
    "---\ntitle: Weekly\nsql:\n  orders: data/orders.csv\n---\n# Weekly\n\n```sql totals\nselect region, count(*) as n from orders group by region order by region\n```\n",
  "queries/revenue.sql": "select sum(n) as revenue from orders\n",
  "data/channels.csv": "id\n1\n",
  "data/orders.csv": "region,n\nwest,2\n",
};

async function startSite(
  files: Record<string, string> = { "pages/index.md": "# Home\n" },
): Promise<McpSite> {
  const root = makeTempProject("biac-mcp-");
  writeProjectFiles(root, files);
  const dev = await makePagesServer(root);
  const listener = await listenPagesServer(dev);
  return { url: listener.url, root };
}

async function connectClient(url: string): Promise<Client> {
  const client = new Client({ name: "biac-test", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`));
  await client.connect(transport);
  return client;
}

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;

function textOf(result: ToolResult): string {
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
  const headers = {
    Host: host,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "Content-Length": String(Buffer.byteLength(INITIALIZE_BODY)),
  };
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: "POST",
        headers,
      },
      (res) => {
        res.resume();
        res.once("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.once("error", reject);
    req.end(INITIALIZE_BODY);
  });
}

describe("biac dev MCP endpoint", () => {
  it("initializes over Streamable HTTP and lists the project catalog tools", async () => {
    const site = await startSite();
    const client = await connectClient(site.url);

    const tools = await client.listTools();
    await client.close();

    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      "get_errors",
      "list_pages",
      "list_queries",
      "list_sources",
      "read_page",
      "read_query",
      "read_source",
    ]);
  });

  it("lists a broken page and returns an empty list once fixed", async () => {
    const site = await startSite({
      "pages/index.md": "# Home\n",
      "pages/broken.md": "---\ntitle: Broken\n---\n\n# Broken\n\n<Callout\n",
    });
    const client = await connectClient(site.url);

    const broken = await client.callTool({
      name: "get_errors",
      arguments: {},
    });
    const errors = JSON.parse(textOf(broken)) as unknown[];
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      file: "pages/broken.md",
      line: 8,
      column: 1,
    });

    writeProjectFile(site.root, "pages/broken.md", "# Fixed\n");
    const fixed = await client.callTool({
      name: "get_errors",
      arguments: {},
    });
    await client.close();

    expect(JSON.parse(textOf(fixed))).toEqual([]);
  });

  it("round-trips every project catalog tool over Streamable HTTP", async () => {
    const site = await startSite(CATALOG_FILES);
    const client = await connectClient(site.url);

    const pages = await client.callTool({ name: "list_pages", arguments: {} });
    const source = await client.callTool({
      name: "read_page",
      arguments: { route: "/weekly" },
    });
    const queries = await client.callTool({
      name: "list_queries",
      arguments: {},
    });
    const sql = await client.callTool({
      name: "read_query",
      arguments: { name: "totals", page: "/weekly" },
    });
    const sources = await client.callTool({
      name: "list_sources",
      arguments: {},
    });
    const definition = await client.callTool({
      name: "read_source",
      arguments: { name: "warehouse" },
    });
    const data = await client.callTool({
      name: "read_source",
      arguments: { name: "data/channels.csv" },
    });
    await client.close();

    expect(JSON.parse(textOf(pages))).toEqual([
      { route: "/", file: "pages/index.md", title: "Home" },
      { route: "/weekly", file: "pages/weekly.md", title: "Weekly" },
    ]);
    expect(textOf(source)).toBe(CATALOG_FILES["pages/weekly.md"]);
    expect(JSON.parse(textOf(queries))).toEqual({
      blocks: [{ name: "totals", page: "/weekly", file: "pages/weekly.md" }],
      files: [{ name: "/queries/revenue", file: "queries/revenue.sql" }],
      tables: [
        {
          name: "channels",
          source: "data/channels.csv",
          scope: "config",
        },
        {
          name: "orders",
          source: "data/orders.csv",
          scope: "page",
          page: "/weekly",
        },
      ],
    });
    expect(textOf(sql)).toBe(
      "select region, count(*) as n from orders group by region order by region",
    );
    expect(JSON.parse(textOf(sources))).toEqual({
      sources: [{ name: "warehouse", url: "data/warehouse.duckdb" }],
      tables: [
        {
          name: "channels",
          source: "data/channels.csv",
          scope: "config",
        },
        {
          name: "orders",
          source: "data/orders.csv",
          scope: "page",
          page: "/weekly",
        },
      ],
      files: ["data/channels.csv", "data/orders.csv"],
    });
    expect(JSON.parse(textOf(definition))).toEqual({
      kind: "source",
      name: "warehouse",
      url: "data/warehouse.duckdb",
    });
    expect(textOf(data)).toBe("id\n1\n");
  });

  it("returns an MCP tool error naming an unknown page route", async () => {
    const site = await startSite();
    const client = await connectClient(site.url);

    const result = await client.callTool({
      name: "read_page",
      arguments: { route: "/missing" },
    });
    await client.close();

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('Unknown page route "/missing"');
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
