import { readFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import type { ViteDevServer } from "vite";
import { describe, expect, it, vi } from "vitest";
import {
  registerDevServerLifecycle,
  WATCH_WAIT_MS,
} from "../lib/dev-server-suite.js";
import { connectMcpClient, toolText } from "../lib/mcp-client.js";
import {
  listenPagesServer,
  makePagesServer,
  waitForWatch,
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
  dev: ViteDevServer;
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

const COMPONENT_SOURCE = `---
description: One figure with its caption
attributes:
  title:
    type: string
    required: true
---

## {{$title}}
`;

async function startSite(
  files: Record<string, string> = { "pages/index.md": "# Home\n" },
): Promise<McpSite> {
  const root = makeTempProject("biac-mcp-");
  writeProjectFiles(root, files);
  const dev = await makePagesServer(root);
  const listener = await listenPagesServer(dev);
  return { url: listener.url, root, dev };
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
    const client = await connectMcpClient(site.url);

    const tools = await client.listTools();
    await client.close();

    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      "clear_filter",
      "get_errors",
      "get_theme",
      "list_components",
      "list_filters",
      "list_pages",
      "list_queries",
      "list_sources",
      "open_page",
      "read_component",
      "read_console",
      "read_page",
      "read_query",
      "read_source",
      "reload_page",
      "reset_filters",
      "run_console_query",
      "run_query",
      "set_console_sql",
      "set_filter",
      "set_theme",
      "write_theme_to_config",
    ]);
  });

  it("advertises the shared input schema on the page control tools", async () => {
    const site = await startSite();
    const client = await connectMcpClient(site.url);

    const tools = await client.listTools();
    await client.close();

    const setFilter = tools.tools.find((tool) => tool.name === "set_filter");
    expect(setFilter?.inputSchema).toMatchObject({
      type: "object",
      properties: {
        id: { type: "string" },
        value: { type: "string" },
      },
      required: ["id", "value"],
    });
  });

  it("returns a tool error naming the dev URL when no browser page is open", async () => {
    const site = await startSite();
    const client = await connectMcpClient(site.url);

    const result = await client.callTool({
      name: "run_query",
      arguments: { sql: "select 1" },
    });
    await client.close();

    expect(result.isError).toBe(true);
    expect(toolText(result)).toMatch(
      /^No open biac page is connected; open http:\/\/localhost:\d+\/ in a browser and retry$/,
    );
  });

  it.each([
    ["open_page", { route: "/weekly" }],
    ["reload_page", {}],
    ["list_filters", {}],
    ["set_filter", { id: "region", value: "West" }],
    ["clear_filter", { id: "region" }],
    ["reset_filters", {}],
  ])(
    "returns a tool error naming the dev URL for %s when no browser page is open",
    async (name, args) => {
      const site = await startSite();
      const client = await connectMcpClient(site.url);

      const result = await client.callTool({ name, arguments: args });
      await client.close();

      expect(result.isError).toBe(true);
      expect(toolText(result)).toMatch(
        /^No open biac page is connected; open http:\/\/localhost:\d+\/ in a browser and retry$/,
      );
    },
  );

  it("refuses a run_query limit beyond the schema maximum", async () => {
    const site = await startSite();
    const client = await connectMcpClient(site.url);

    const result = await client.callTool({
      name: "run_query",
      arguments: { sql: "select 1", limit: 1001 },
    });
    await client.close();

    expect(result.isError).toBe(true);
    expect(toolText(result)).toContain("1000");
  });

  it("lists a broken page and returns an empty list once fixed", async () => {
    const site = await startSite({
      "pages/index.md": "# Home\n",
      "pages/broken.md": "---\ntitle: Broken\n---\n\n# Broken\n\n<Callout\n",
    });
    const client = await connectMcpClient(site.url);

    const broken = await client.callTool({
      name: "get_errors",
      arguments: {},
    });
    const errors = JSON.parse(toolText(broken)) as unknown[];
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

    expect(JSON.parse(toolText(fixed))).toEqual([]);
  });

  it("round-trips every project catalog tool over Streamable HTTP", async () => {
    const site = await startSite(CATALOG_FILES);
    const client = await connectMcpClient(site.url);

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

    expect(JSON.parse(toolText(pages))).toEqual([
      { route: "/", file: "pages/index.md", title: "Home" },
      { route: "/weekly", file: "pages/weekly.md", title: "Weekly" },
    ]);
    expect(toolText(source)).toBe(CATALOG_FILES["pages/weekly.md"]);
    expect(JSON.parse(toolText(queries))).toEqual({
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
    expect(toolText(sql)).toBe(
      "select region, count(*) as n from orders group by region order by region",
    );
    expect(JSON.parse(toolText(sources))).toEqual({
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
    expect(JSON.parse(toolText(definition))).toEqual({
      kind: "source",
      name: "warehouse",
      url: "data/warehouse.duckdb",
    });
    expect(toolText(data)).toBe("id\n1\n");
  });

  it("lists and reads project components over Streamable HTTP", async () => {
    const site = await startSite({
      "pages/index.md": "# Home\n",
      "components/KpiCard.md": COMPONENT_SOURCE,
    });
    const client = await connectMcpClient(site.url);

    const list = await client.callTool({
      name: "list_components",
      arguments: {},
    });
    const source = await client.callTool({
      name: "read_component",
      arguments: { name: "KpiCard" },
    });
    const unknown = await client.callTool({
      name: "read_component",
      arguments: { name: "KpiKard" },
    });
    const escape = await client.callTool({
      name: "read_component",
      arguments: { name: "../pages/index.md" },
    });
    await client.close();

    expect(JSON.parse(toolText(list))).toEqual([
      {
        name: "KpiCard",
        file: "components/KpiCard.md",
        description: "One figure with its caption",
        attributes: { title: { type: "string", required: true } },
      },
    ]);
    expect(toolText(source)).toBe(COMPONENT_SOURCE);
    expect(unknown.isError).toBe(true);
    expect(toolText(unknown)).toContain("did you mean KpiCard?");
    expect(escape.isError).toBe(true);
    expect(toolText(escape)).toContain('"../pages/index.md"');
  });

  it("lists no components and reports the file when one breaks", async () => {
    const site = await startSite();
    const client = await connectMcpClient(site.url);

    const empty = await client.callTool({
      name: "list_components",
      arguments: {},
    });
    const missing = await client.callTool({
      name: "read_component",
      arguments: { name: "KpiCard" },
    });

    writeProjectFile(
      site.root,
      "components/Broken.md",
      "---\ntype: component\n---\n",
    );
    const broken = await client.callTool({
      name: "list_components",
      arguments: {},
    });
    await client.close();

    expect(JSON.parse(toolText(empty))).toEqual([]);
    expect(toolText(missing)).toContain("declares no components");
    expect(broken.isError).toBe(true);
    expect(toolText(broken)).toContain("components/Broken.md");
  });

  it("writes a validated theme into biac.config.ts and reloads through the watcher", async () => {
    const site = await startSite({
      "biac.config.ts": `// keep this comment
export default {
  title: "Site",
  theme: "light",
};
`,
      "pages/index.md": "# Home\n",
    });
    await waitForWatch(site.dev, site.root, "biac.config.ts");
    await site.dev.transformRequest("virtual:biac-config");
    const send = vi.spyOn(site.dev.environments.client.hot, "send");
    const client = await connectMcpClient(site.url);

    const result = await client.callTool({
      name: "write_theme_to_config",
      arguments: {
        mode: "dark",
        brand: {
          colors: { primary: { light: "#154886", dark: "#60a5fa" } },
        },
      },
    });
    await client.close();

    expect(result.isError).toBeFalsy();
    const payload = JSON.parse(toolText(result)) as {
      configMode: string;
      configBrand: { colors: { primary: { light: string; dark: string } } };
      reloaded: boolean;
    };
    expect(payload.configMode).toBe("dark");
    expect(payload.configBrand.colors.primary).toEqual({
      light: "#154886",
      dark: "#60a5fa",
    });
    expect(payload.reloaded).toBe(true);
    const text = readFileSync(join(site.root, "biac.config.ts"), "utf8");
    expect(text).toContain("// keep this comment");
    expect(text).toContain('title: "Site"');
    expect(text).toContain('theme: "dark"');
    expect(text).toContain('"light":"#154886"');
    await vi.waitFor(
      () => expect(send).toHaveBeenCalledWith({ type: "full-reload" }),
      { timeout: WATCH_WAIT_MS },
    );
    expect(
      (await site.dev.transformRequest("virtual:biac-config"))?.code,
    ).toContain('"dark"');
  });

  it("refuses an invalid write_theme_to_config colour and leaves the file untouched", async () => {
    const source = 'export default { title: "Site", theme: "light" };\n';
    const site = await startSite({
      "biac.config.ts": source,
      "pages/index.md": "# Home\n",
    });
    await waitForWatch(site.dev, site.root, "biac.config.ts");
    const send = vi.spyOn(site.dev.environments.client.hot, "send");
    const client = await connectMcpClient(site.url);

    const result = await client.callTool({
      name: "write_theme_to_config",
      arguments: {
        brand: {
          colors: { primary: { light: "#fdf6e3", dark: "#60a5fa" } },
        },
      },
    });
    await client.close();

    expect(result.isError).toBe(true);
    expect(toolText(result)).toMatch(
      /brand\.colors\.primary\.light: #fdf6e3 against --primary-foreground #ffffff/,
    );
    expect(readFileSync(join(site.root, "biac.config.ts"), "utf8")).toBe(
      source,
    );
    expect(
      send.mock.calls.some(
        ([payload]) =>
          typeof payload === "object" &&
          (payload as { type?: string }).type === "full-reload",
      ),
    ).toBe(false);
  });

  it("refuses a non-literal config on write_theme_to_config naming the property", async () => {
    const source = "export default makeConfig();\n";
    const site = await startSite({
      "biac.config.ts": source,
      "pages/index.md": "# Home\n",
    });
    const client = await connectMcpClient(site.url);

    const result = await client.callTool({
      name: "write_theme_to_config",
      arguments: { mode: "dark" },
    });
    await client.close();

    expect(result.isError).toBe(true);
    expect(toolText(result)).toMatch(/cannot edit theme.*biac\.config\.ts/);
    expect(readFileSync(join(site.root, "biac.config.ts"), "utf8")).toBe(
      source,
    );
  });

  it("returns an MCP tool error naming an unknown page route", async () => {
    const site = await startSite();
    const client = await connectMcpClient(site.url);

    const result = await client.callTool({
      name: "read_page",
      arguments: { route: "/missing" },
    });
    await client.close();

    expect(result.isError).toBe(true);
    expect(toolText(result)).toContain('Unknown page route "/missing"');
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
