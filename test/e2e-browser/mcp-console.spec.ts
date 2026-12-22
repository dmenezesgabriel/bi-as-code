import type { Locator, Page } from "@playwright/test";
import type { ConsoleState } from "../../src/contract/agent.js";
import {
  callJson,
  connectMcpClient,
  type McpClient,
} from "../lib/mcp-client.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";

const CONSOLE_ROUTE = "/__biac/console/";

const STATEMENT =
  "select region, count(*) as orders from orders group by region order by orders desc";

const THREE_ROWS = [
  { region: "West", orders: 140 },
  { region: "North", orders: 120 },
  { region: "South", orders: 95 },
];

function consoleEditor(page: Page): Locator {
  return page.getByRole("textbox", { name: "SQL statement" });
}

function resultPane(page: Page): Locator {
  return page.getByRole("region", { name: "Result" });
}

/** Opens the console the way an agent does, and returns once it is mounted. */
async function openConsole(
  page: Page,
  client: McpClient,
  url: string,
): Promise<void> {
  await page.goto(url);
  const opened = await callJson<{ route: string }>(client, "open_page", {
    route: CONSOLE_ROUTE,
  });
  expect(opened).toEqual({ route: CONSOLE_ROUTE });
  await expect(
    page.getByRole("heading", { level: 1, name: "Query console" }),
  ).toBeVisible();
}

/** The console's answer while a tab is open but its dev-only route is not. */
async function consoleRouteError(client: McpClient): Promise<string> {
  try {
    await callJson<ConsoleState>(client, "read_console");
    return "read_console answered with no console mounted";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Types `statement` over the editor, as a reader selecting all would. */
async function retypeStatement(page: Page, statement: string): Promise<void> {
  await consoleEditor(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(statement);
  await page.keyboard.press("Escape");
}

test("set_console_sql and run_console_query drive the console a reader sees", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  const client = await connectMcpClient(biacDev.url);

  await page.goto(biacDev.url);
  await expect
    .poll(() => consoleRouteError(client), { timeout: 20_000 })
    .toContain(CONSOLE_ROUTE);

  await openConsole(page, client, biacDev.url);
  const set = await callJson<ConsoleState>(client, "set_console_sql", {
    sql: STATEMENT,
  });
  expect(set).toMatchObject({ sql: STATEMENT, status: "empty" });
  expect(set.tables).toContain("orders");
  await expect(consoleEditor(page)).toHaveText(STATEMENT);

  const ran = await callJson<ConsoleState>(client, "run_console_query");
  expect(ran).toMatchObject({
    sql: STATEMENT,
    status: "rows",
    columns: ["region", "orders"],
    rows: THREE_ROWS,
    truncated: false,
  });
  expect(await callJson<ConsoleState>(client, "read_console")).toEqual(ran);
  const pane = resultPane(page);
  await expect(pane).toContainText("3 rows");
  const rows = pane.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toHaveText(/West\s*140/);
  await expect(rows.last()).toHaveText(/South\s*95/);

  await retypeStatement(page, STATEMENT);
  await page.getByRole("button", { name: "Run" }).click();
  await expect
    .poll(
      async () => (await callJson<ConsoleState>(client, "read_console")).status,
    )
    .toBe("rows");
  const clicked = await callJson<ConsoleState>(client, "read_console");
  expect(clicked).toMatchObject({
    sql: STATEMENT,
    status: "rows",
    rows: THREE_ROWS,
  });

  await client.close();
  expect(errors).toEqual([]);
});

test("a refused write is reported through read_console and leaves the console working", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  const client = await connectMcpClient(biacDev.url);
  await openConsole(page, client, biacDev.url);

  await callJson<ConsoleState>(client, "set_console_sql", {
    sql: "delete from orders",
  });
  const refused = await callJson<ConsoleState>(client, "run_console_query");
  expect(refused).not.toHaveProperty("rows");
  if (refused.status !== "error") {
    throw new Error(`expected a refusal, got ${JSON.stringify(refused)}`);
  }
  expect(refused.error).toContain("read-only");
  expect(refused.error).toContain("delete from orders");
  expect(await callJson<ConsoleState>(client, "read_console")).toEqual(refused);
  await expect(resultPane(page).getByRole("alert")).toContainText(
    "delete from orders",
  );
  await expect(resultPane(page).getByRole("table")).toHaveCount(0);

  await callJson<ConsoleState>(client, "set_console_sql", { sql: STATEMENT });
  expect(
    await callJson<ConsoleState>(client, "run_console_query"),
  ).toMatchObject({ status: "rows", rows: THREE_ROWS });
  await expect(resultPane(page).getByRole("alert")).toHaveCount(0);
  await expect(resultPane(page)).toContainText("3 rows");

  await client.close();
  expect(errors).toEqual([]);
});
