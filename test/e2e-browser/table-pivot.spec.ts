import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { addDaysIso, downloadCsv, readOrderDates } from "./table-support.js";

/** The pivot's result table: the only table whose headers name regions. */
function pivotTable(page: Page): Locator {
  return page.getByRole("table").filter({
    has: page.getByRole("columnheader", { name: "West", exact: true }),
  });
}

/** The `DataTable` root — the table, its pager and its footer controls. */
function pivotWidget(page: Page): Locator {
  return page.locator("div.py-2").filter({ has: pivotTable(page) });
}

/** The rendered column headers, left to right. */
async function headers(table: Locator): Promise<string[]> {
  return table.locator("th").allTextContents();
}

/** The first data row's cells. */
async function firstRow(table: Locator): Promise<string[]> {
  return table.locator("tbody tr").first().locator("td").allTextContents();
}

/**
 * The text of the pivot's section: the heading's siblings up to the next
 * heading. A table with no rows renders its empty face instead of a table,
 * so this is the one locator that survives both states.
 */
async function pivotSectionText(page: Page): Promise<string> {
  return page
    .getByRole("heading", { level: 3, name: "Region by week" })
    .evaluate((heading) => {
      let text = "";
      for (
        let node = heading.nextElementSibling;
        node !== null && !/^H[1-6]$/.test(node.tagName);
        node = node.nextElementSibling
      ) {
        text += `${node.textContent ?? ""} `;
      }
      return text;
    });
}

/** One day-grain `region_week_orders` row, read from the shipped fixture. */
interface OrderRow {
  readonly week: string;
  readonly order_date: string;
  readonly region: string;
}

/** Every order in `data/orders.csv`, so expected counts derive from data. */
function readOrders(projectDir: string): OrderRow[] {
  const [header, ...lines] = readFileSync(
    join(projectDir, "data/orders.csv"),
    "utf8",
  )
    .trim()
    .split("\n");
  const column = (name: string) => header!.split(",").indexOf(name);
  return lines.map((line) => {
    const cells = line.split(",");
    return {
      week: cells[column("week")]!,
      order_date: cells[column("order_date")]!,
      region: cells[column("region")]!,
    };
  });
}

/** The pivot's rows for the window `start`..`end`, in week order. */
function expectedPivotRows(
  orders: readonly OrderRow[],
  start: string,
  end: string,
): string[][] {
  const counts = new Map<string, Record<string, number>>();
  for (const order of orders) {
    if (order.order_date < start || order.order_date > end) continue;
    const week = counts.get(order.week) ?? {};
    week[order.region] = (week[order.region] ?? 0) + 1;
    counts.set(order.week, week);
  }
  return [...counts.entries()]
    .sort(([left], [right]) => Number(left) - Number(right))
    .map(([week, cells]) => [
      week,
      String(cells.North ?? 0),
      String(cells.South ?? 0),
      String(cells.West ?? 0),
    ]);
}

/** Picks an absolute window in the Ordered date range. */
async function pickOrderedWindow(
  page: Page,
  start: string,
  end: string,
): Promise<void> {
  await page.locator("#ordered").click();
  await page.getByLabel("Start date").fill(start);
  await page.getByLabel("End date").fill(end);
  await expect
    .poll(() => new URL(page.url()).searchParams.get("ordered"))
    .toBe(`${start} to ${end}`);
}

test("the Region by week pivot turns a column's values into region columns", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const table = pivotTable(page);
  await expect(
    page.getByRole("heading", { level: 3, name: "Region by week" }),
  ).toBeVisible();
  await expect(table).toBeVisible();

  // One row per week, one generated column per region, in sorted order.
  expect(await headers(table)).toEqual(["Week", "North", "South", "West"]);
  await expect(pivotWidget(page)).toContainText("Page 1 of 2 · 13 rows");
  const first = await firstRow(table);
  expect(first).toEqual(["1", "14", "8", "4"]);

  expect(errors).toEqual([]);
});

test("the Ordered window narrows the pivot to the weeks it covers", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  const dates = readOrderDates(biacDev.projectDir);
  const end = dates.reduce((left, right) => (left > right ? left : right));
  const start = addDaysIso(end, -27);
  const expected = expectedPivotRows(
    readOrders(biacDev.projectDir),
    start,
    end,
  );

  await page.goto(`${biacDev.url}weekly-review`);
  await pickOrderedWindow(page, start, end);

  const table = pivotTable(page);
  await expect(table.getByRole("row")).toHaveCount(expected.length + 1);
  await expect
    .poll(() =>
      table
        .locator("tbody tr")
        .evaluateAll((rows) =>
          rows.map((row) =>
            [...row.querySelectorAll("td")].map(
              (cell) => cell.textContent ?? "",
            ),
          ),
        ),
    )
    .toEqual(expected);

  expect(errors).toEqual([]);
});

test("South sorts the pivot descending, ascending, then back to query order", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const table = pivotTable(page);
  const southHeader = table.locator("th").nth(2);
  await expect(southHeader).toHaveAttribute("aria-sort", "none");

  await table.getByRole("button", { name: "South" }).click();
  await expect(southHeader).toHaveAttribute("aria-sort", "descending");
  // Descending by South: week 1 is the only week with eight orders.
  expect(await firstRow(table)).toEqual(["1", "14", "8", "4"]);

  await table.getByRole("button", { name: "South" }).click();
  await expect(southHeader).toHaveAttribute("aria-sort", "ascending");
  // Ascending: every later week holds seven; the stable sort keeps week 2 first.
  expect(await firstRow(table)).toEqual(["2", "13", "7", "5"]);

  await table.getByRole("button", { name: "South" }).click();
  await expect(southHeader).toHaveAttribute("aria-sort", "none");
  expect(await firstRow(table)).toEqual(["1", "14", "8", "4"]);

  expect(errors).toEqual([]);
});

test("the pivot downloads every row, follows a hidden column, and survives a reload", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  const table = pivotTable(page);
  await expect(table).toBeVisible();

  const full = await downloadCsv(page, pivotWidget(page));
  expect(full.filename).toBe("region_week_orders.csv");
  expect(full.lines[0]).toBe("\ufeffWeek,North,South,West");
  expect(full.lines).toHaveLength(14);
  expect(full.lines[1]).toBe("1,14,8,4");

  // A hidden column leaves the table and the file; the layout survives reload.
  await pivotWidget(page).getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "South" }).uncheck();
  await page.keyboard.press("Escape");
  await expect(table.locator("th")).toHaveCount(3);
  expect(await headers(table)).toEqual(["Week", "North", "West"]);

  const hidden = await downloadCsv(page, pivotWidget(page));
  expect(hidden.lines[0]).toBe("\ufeffWeek,North,West");
  expect(hidden.lines[1]).toBe("1,14,4");

  await page.reload();
  await expect(table).toBeVisible();
  expect(await headers(table)).toEqual(["Week", "North", "West"]);

  await pivotWidget(page).getByRole("button", { name: "Columns" }).click();
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await headers(table)).toEqual(["Week", "North", "South", "West"]);

  expect(errors).toEqual([]);
});

test("an Ordered window with no orders keeps the pivot's shared empty state", async ({
  page,
  biacDevMutable,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  await pickOrderedWindow(page, "2019-01-01", "2019-01-31");

  await expect.poll(() => pivotSectionText(page)).toContain("0 rows");
  await expect(page.getByRole("alert")).toHaveCount(0);

  expect(errors).toEqual([]);
});
