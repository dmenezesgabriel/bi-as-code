import { connectMcpClient, toolText } from "../lib/mcp-client.js";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
} from "./dev-server.fixture.js";

async function waitForIndexTable(page: import("@playwright/test").Page) {
  const result = resultTables(page).first();
  await expect(result.getByRole("row")).toHaveCount(4);
}

test("run_query returns rows from the open page's DuckDB runtime", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const client = await connectMcpClient(biacDev.url);

  const beforePage = await client.callTool({
    name: "run_query",
    arguments: { sql: "select 1 as n" },
  });
  expect(beforePage.isError).toBe(true);
  expect(toolText(beforePage)).toContain(`open ${biacDev.url}`);

  await page.goto(biacDev.url);
  await waitForIndexTable(page);

  const rows = await client.callTool({
    name: "run_query",
    arguments: {
      sql: "select region, count(*) as n from orders group by region order by region",
    },
  });
  expect(JSON.parse(toolText(rows))).toEqual({
    columns: ["region", "n"],
    rows: [
      { region: "North", n: 120 },
      { region: "South", n: 95 },
      { region: "West", n: 140 },
    ],
    truncated: false,
  });

  const limited = await client.callTool({
    name: "run_query",
    arguments: {
      sql: "select region, count(*) as n from orders group by region order by region",
      limit: 2,
    },
  });
  expect(JSON.parse(toolText(limited))).toEqual({
    columns: ["region", "n"],
    rows: [
      { region: "North", n: 120 },
      { region: "South", n: 95 },
    ],
    truncated: true,
  });

  await client.close();
  expect(errors).toEqual([]);
});

test("list_components and read_component describe the project's own tags", async ({
  biacDev,
}) => {
  const client = await connectMcpClient(biacDev.url);

  const list = await client.callTool({
    name: "list_components",
    arguments: {},
  });
  const card = await client.callTool({
    name: "read_component",
    arguments: { name: "KpiCard" },
  });
  const unknown = await client.callTool({
    name: "read_component",
    arguments: { name: "KpiKard" },
  });
  await client.close();

  const components = JSON.parse(toolText(list)) as {
    name: string;
    file: string;
    attributes: Record<string, { type: string; required: boolean }>;
  }[];
  expect(components.map((component) => component.name)).toEqual([
    "KpiCard",
    "RevenueSpark",
  ]);
  expect(components[0]!.file).toBe("components/KpiCard.md");
  expect(components[0]!.attributes.title).toEqual({
    type: "string",
    required: true,
  });
  expect(components[1]!.attributes.region).toMatchObject({
    type: "string",
    required: true,
    options: ["North", "South", "West"],
  });
  expect(toolText(card)).toContain("description: One figure with its caption");
  expect(toolText(card)).toContain("<BigValue");
  expect(unknown.isError).toBe(true);
  expect(toolText(unknown)).toContain("did you mean KpiCard?");
});

test("run_query refuses non-SELECT and multiple statements naming the SQL", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(biacDev.url);
  await waitForIndexTable(page);
  const client = await connectMcpClient(biacDev.url);

  const write = await client.callTool({
    name: "run_query",
    arguments: { sql: "delete from orders" },
  });
  expect(write.isError).toBe(true);
  expect(toolText(write)).toContain("delete from orders");

  const multiple = await client.callTool({
    name: "run_query",
    arguments: { sql: "select 1; select 2" },
  });
  expect(multiple.isError).toBe(true);
  expect(toolText(multiple)).toContain("more than one statement");
  expect(toolText(multiple)).toContain("select 1; select 2");

  await client.close();
  expect(errors).toEqual([]);
});
