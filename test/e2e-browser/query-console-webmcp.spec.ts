import type { Locator, Page } from "@playwright/test";
import type { ConsoleState } from "../../src/contract/agent.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { POLYFILL_PATH, callTool, webMcpToolNames } from "./webmcp-page.js";

const CONSOLE_ROUTE = "__biac/console/";

const STATEMENT =
  "select region, count(*) as orders from orders group by region order by orders desc";

const THREE_ROWS = [
  { region: "West", orders: 140 },
  { region: "North", orders: 120 },
  { region: "South", orders: 95 },
];

/** The tools the console route lights up: the app's chrome and sidebar, the
 * result grid's three, and the console's own three. A manifest page's filter
 * tools are absent because this route has no filters. */
const CONSOLE_TOOL_NAMES = [
  "list_pages",
  "list_tables",
  "open_page",
  "paginate_table",
  "read_chrome",
  "read_console",
  "reload_page",
  "run_console_query",
  "search_pages",
  "set_console_sql",
  "set_language",
  "set_theme",
  "sort_table",
].sort();

function consoleEditor(page: Page): Locator {
  return page.getByRole("textbox", { name: "SQL statement" });
}

function resultPane(page: Page): Locator {
  return page.getByRole("region", { name: "Result" });
}

/** Opens the console with the polyfill standing in for a browser's WebMCP. */
async function openConsole(page: Page, url: string): Promise<string[]> {
  await page.addInitScript({ path: POLYFILL_PATH });
  const errors = collectConsoleErrors(page);
  await page.goto(new URL(CONSOLE_ROUTE, url).href);
  await expect(
    page.getByRole("heading", { level: 1, name: "Query console" }),
  ).toBeVisible();
  return errors;
}

test("the console's tools set the statement, run it and read back what the page shows", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = await openConsole(page, biacDev.url);
  expect(await webMcpToolNames(page)).toEqual(CONSOLE_TOOL_NAMES);

  const set = (await callTool(page, "set_console_sql", {
    sql: STATEMENT,
  })) as ConsoleState;
  expect(set).toMatchObject({ sql: STATEMENT, status: "empty" });
  expect(set.tables).toContain("orders");
  await expect(consoleEditor(page)).toHaveText(STATEMENT);

  const ran = (await callTool(page, "run_console_query")) as ConsoleState;
  expect(ran).toMatchObject({
    sql: STATEMENT,
    status: "rows",
    columns: ["region", "orders"],
    rows: THREE_ROWS,
    truncated: false,
  });
  expect(await callTool(page, "read_console")).toEqual(ran);
  const pane = resultPane(page);
  await expect(pane).toContainText("3 rows");
  const rows = pane.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toHaveText(/West\s*140/);
  await expect(rows.last()).toHaveText(/South\s*95/);

  const listed = (await callTool(page, "list_tables")) as {
    tables: {
      id: string;
      name: string;
      rowCount: number;
      pageCount: number;
      columns: { id: string }[];
    }[];
  };
  const grid = listed.tables.find((table) => table.name === "console");
  expect(grid).toMatchObject({ rowCount: 3, pageCount: 1 });
  expect(grid?.columns.map((column) => column.id)).toEqual([
    "region",
    "orders",
  ]);

  const header = pane.getByRole("columnheader", { name: "Orders" });
  await callTool(page, "sort_table", {
    table: grid?.id,
    column: "orders",
    direction: "asc",
  });
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  await expect(rows.first()).toHaveText(/South\s*95/);
  expect(await callTool(page, "read_console")).toEqual(ran);

  expect(errors).toEqual([]);
});

test("a refused write reaches the pane through the console's own tools", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = await openConsole(page, biacDev.url);

  expect(
    await callTool(page, "set_console_sql", { sql: "delete from orders" }),
  ).toMatchObject({ sql: "delete from orders" });
  const refused = (await callTool(page, "run_console_query")) as ConsoleState;
  expect(refused).not.toHaveProperty("rows");
  if (refused.status !== "error") {
    throw new Error(`expected a refusal, got ${JSON.stringify(refused)}`);
  }
  expect(refused.error).toContain("read-only");
  expect(refused.error).toContain("delete from orders");
  expect(await callTool(page, "read_console")).toEqual(refused);
  await expect(resultPane(page).getByRole("alert")).toContainText(
    "delete from orders",
  );
  await expect(resultPane(page).getByRole("table")).toHaveCount(0);

  expect(errors).toEqual([]);
});
