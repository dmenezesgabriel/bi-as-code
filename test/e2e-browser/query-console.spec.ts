import type { Page } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import {
  CONSOLE_ROUTE,
  STATEMENT,
  THREE_ROWS,
  consoleEditor,
  resultPane,
  typeStatement,
} from "./query-console-page.js";
import { startShippedPreview, stopShippedPreview } from "./shipped-preview.js";

/** One region's order count, as the overview page and the console state it. */
interface RegionOrders {
  readonly region: string;
  readonly orders: number;
}

/** Opens the console and returns once its page has mounted. */
async function openConsole(page: Page, url: string): Promise<void> {
  await page.goto(new URL(CONSOLE_ROUTE, url).href);
  await expect(
    page.getByRole("heading", { level: 1, name: "Query console" }),
  ).toBeVisible();
}

/**
 * The figures the example project's `/` states in its Markdown table: the
 * counts the demo's statement is expected to return. A live result table has
 * sortable headers, so the table without a header button is the prose one.
 */
async function overviewFigures(
  page: Page,
  url: string,
): Promise<RegionOrders[]> {
  await page.goto(url);
  const table = page.locator("main table:not(:has(th button))");
  // `evaluateAll` does not wait, unlike an assertion, so the table is waited
  // for before it is read — the page mounts after the navigation resolves.
  await expect(table).toBeVisible();
  const cells = await table
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll("td")].map((cell) =>
          (cell.textContent ?? "").trim(),
        ),
      ),
    );
  return cells.map(([region, orders]) => ({
    region: region ?? "",
    orders: Number(orders),
  }));
}

/** The result table's rows, read cell by cell as a reader sees them. */
async function displayedRows(page: Page): Promise<RegionOrders[]> {
  const cells = await resultPane(page)
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll("td")].map((cell) =>
          (cell.textContent ?? "").trim(),
        ),
      ),
    );
  return cells.map(([region, orders]) => ({
    region: region ?? "",
    orders: Number(orders),
  }));
}

/**
 * Waits for the result table to hold exactly `expected` rows. The pane walks
 * empty → running → rows, so the rows are what the assertions wait on; the
 * absence of an alert or the count line lands a state earlier.
 */
async function expectRows(
  page: Page,
  expected: readonly RegionOrders[],
): Promise<void> {
  await expect.poll(() => displayedRows(page)).toEqual(expected);
}

/** Types `statement` over the editor and presses Run, as the demo does. */
async function runStatement(page: Page, statement: string): Promise<void> {
  await typeStatement(page, statement);
  await page.getByRole("button", { name: "Run" }).click();
}

test("the console opens cold inside the app chrome and waits for a statement", async ({
  page,
  biacDev,
}) => {
  // Arrange
  const errors = collectConsoleErrors(page);

  // Act
  await openConsole(page, biacDev.url);

  // Assert — the route is not a page: chrome yes, Edit link no.
  await expect(page).toHaveTitle("Query console");
  await expect(
    page.getByRole("navigation", { name: "Site navigation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Edit" }),
  ).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Tables" })).toContainText(
    "orders",
  );
  await expect(page.getByRole("button", { name: "Run" })).toBeDisabled();
  await expect(resultPane(page)).toContainText("No statement has run.");
  expect(errors).toEqual([]);
});

test("one statement returns the figures the overview page counts", async ({
  page,
  biacDev,
}) => {
  // Arrange — the expected rows are read off the page that states them.
  const errors = collectConsoleErrors(page);
  const figures = await overviewFigures(page, biacDev.url);
  const expected = [...figures].sort(
    (left, right) => right.orders - left.orders,
  );
  expect(expected).toEqual(THREE_ROWS);

  // Act
  await openConsole(page, biacDev.url);
  await runStatement(page, STATEMENT);

  // Assert
  await expect(resultPane(page)).toContainText("3 rows");
  await expectRows(page, expected);
  expect(errors).toEqual([]);
});

test("Ctrl-Enter runs the statement the editor holds", async ({
  page,
  biacDev,
}) => {
  // Arrange
  const errors = collectConsoleErrors(page);
  await openConsole(page, biacDev.url);
  await typeStatement(page, STATEMENT);

  // Act
  await consoleEditor(page).press("ControlOrMeta+Enter");

  // Assert
  await expect(resultPane(page)).toContainText("3 rows");
  await expectRows(page, THREE_ROWS);
  expect(errors).toEqual([]);
});

test("an engine error names the table, and one Run later the console recovers", async ({
  page,
  biacDev,
}) => {
  // Arrange
  const errors = collectConsoleErrors(page);
  await openConsole(page, biacDev.url);

  // Act — a table no page declares.
  await runStatement(page, "select * from nowhere");

  // Assert
  await expect(resultPane(page).getByRole("alert")).toContainText("nowhere");
  await expect(resultPane(page).getByRole("table")).toHaveCount(0);

  // Act — the demo's own statement, one Run later.
  await runStatement(page, STATEMENT);

  // Assert
  await expect(resultPane(page).getByRole("alert")).toHaveCount(0);
  await expectRows(page, THREE_ROWS);
  expect(errors).toEqual([]);
});

test("a write is refused before the engine, and the console still runs a read", async ({
  page,
  biacDev,
}) => {
  // Arrange
  const errors = collectConsoleErrors(page);
  await openConsole(page, biacDev.url);

  // Act
  await runStatement(page, "delete from orders");

  // Assert — the refusal names the statement and shows no rows.
  const alert = resultPane(page).getByRole("alert");
  await expect(alert).toContainText("Refusing to run SQL");
  await expect(alert).toContainText("delete from orders");
  await expect(resultPane(page).getByRole("table")).toHaveCount(0);

  // Act — the read that answers afterwards.
  await runStatement(page, STATEMENT);

  // Assert
  await expectRows(page, THREE_ROWS);
  expect(errors).toEqual([]);
});

// One build for the whole file: the preview test only reads it.
let shipped: Awaited<ReturnType<typeof startShippedPreview>>;

test.beforeAll(async () => {
  shipped = await startShippedPreview("biac-console-");
});

test.afterAll(async () => {
  await stopShippedPreview(shipped);
});

test("a built project has no console: the route renders the not-found page", async ({
  page,
}) => {
  // Arrange
  const errors = collectConsoleErrors(page);

  // Act — `biac build` + `biac preview`, at the console's own address.
  await page.goto(new URL(CONSOLE_ROUTE, shipped.preview.url).href);

  // Assert
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Page not found");
  await expect(
    page.getByRole("heading", { name: "Query console" }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});
