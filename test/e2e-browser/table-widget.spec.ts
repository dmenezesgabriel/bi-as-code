import type { Locator, Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  collectConsoleErrors,
  expect,
  instrumentWorkerPosts,
  resultTables,
  test,
  workerPosts,
} from "./dev-server.fixture.js";
import { downloadCsv } from "./table-support.js";
import { expectMinTargetSize } from "./target-size.js";
import { textBounds } from "./text-bounds.js";

/**
 * A `DataTable` root — `div.py-2` wraps the scrollable table and the pager.
 * Filtering on the inner table (not the caption text) keeps the locator
 * stable while the pager caption changes between "Page 1/2/4 of 4".
 */
function tableRegions(page: Page) {
  return page.locator("div.py-2").filter({ has: resultTables(page) });
}

/**
 * weekly-review's weekly_trend `<Table>` widget in Quarter detail: its
 * unique "Share of week" header names it while the hidden Order-mix tab's
 * region_week table also pages 39 rows.
 */
function weeklyTrendRegion(page: Page) {
  return tableRegions(page).filter({
    has: page.locator("th", { hasText: "Share of week" }),
  });
}

/** Opens weekly-review and returns the weekly_trend table once its first page paints. */
async function openWeeklyTrendTable(
  page: Page,
  baseUrl: string,
): Promise<{ widget: Locator; table: Locator }> {
  await page.goto(`${baseUrl}weekly-review`);
  const widget = weeklyTrendRegion(page);
  const table = widget.locator("table");
  await expect(table.getByRole("row")).toHaveCount(11);
  return { widget, table };
}

/**
 * How far a header label's text ends from its first-row figure's text, in
 * px: 0 when the label sits flush over its column.
 */
async function headerOffset(table: Locator, title: string): Promise<number> {
  const headers = await table.locator("th").allTextContents();
  const index = headers.indexOf(title);
  if (index < 0) {
    throw new Error(`no header "${title}"; expected one of ${headers}`);
  }
  const label = table.locator("th").nth(index).getByRole("button");
  const cell = table.locator("tbody tr").first().locator("td").nth(index);
  return (await textBounds(cell)).right - (await textBounds(label)).right;
}

/** weekly-review's weekly_trend `<Table>` widget, loaded at `width` px. */
async function weeklyReviewWidget(
  page: Page,
  baseUrl: string,
  width: number,
): Promise<Locator> {
  await page.setViewportSize({ width, height: 800 });
  const { table } = await openWeeklyTrendTable(page, baseUrl);
  return table;
}

function firstRowCells(table: Locator) {
  return table.locator("tbody tr").first().locator("td").allTextContents();
}

test.beforeEach(async ({ page }) => {
  // Sort and pagination are client-side transforms — every worker post
  // after first render would mean a re-query leaked in.
  await instrumentWorkerPosts(page);
});

test("weekly-review's <Table> sorts client-side through the 3-state cycle", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  // The weekly_trend widget in Quarter detail — the last region paging 39
  // rows; the west_orders fence's result follows it in document order.
  const { widget, table } = await openWeeklyTrendTable(
    page,
    biacDevMutable.url,
  );

  const ordersHeader = widget.locator("th", {
    has: page.getByRole("button", { name: "Orders" }),
  });
  await expect(ordersHeader).toHaveAttribute("aria-sort", "none");
  // Authored `order by week, region` — week 1 opens North/South/West.
  expect(await firstRowCells(table)).toEqual(["North", "1", "14", "53.8%"]);

  const postsBefore = await workerPosts(page);

  // Click-to-sorted latency, measured inside the page: dispatch the click
  // and wait on the tbody mutation React commits for the re-sorted rows.
  const sortMs = await table.evaluate((widgetTable) => {
    const tbody = widgetTable.querySelector("tbody");
    if (!tbody) throw new Error("widget tbody not found");
    const button = [...widgetTable.querySelectorAll("th button")].find((b) =>
      b.textContent?.startsWith("Orders"),
    );
    if (!button) throw new Error("Orders header button not found");
    const t0 = performance.now();
    return new Promise<number>((resolve) => {
      new MutationObserver(() => resolve(performance.now() - t0)).observe(
        tbody,
        { childList: true, subtree: true, characterData: true },
      );
      (button as HTMLButtonElement).click();
    });
  });
  test.info().annotations.push({
    type: "sort-ms",
    description: String(Math.round(sortMs)),
  });

  await expect(ordersHeader).toHaveAttribute("aria-sort", "descending");
  // Desc by orders: week 13 West (22) tops the set.
  expect(await firstRowCells(table)).toEqual(["West", "13", "22", "64.7%"]);

  await widget.getByRole("button", { name: "Orders" }).click();
  await expect(ordersHeader).toHaveAttribute("aria-sort", "ascending");
  // Asc: week 1 West (4) is the minimum.
  expect(await firstRowCells(table)).toEqual(["West", "1", "4", "15.4%"]);

  await widget.getByRole("button", { name: "Orders" }).click();
  await expect(ordersHeader).toHaveAttribute("aria-sort", "none");
  // Third click restores the authored query order.
  expect(await firstRowCells(table)).toEqual(["North", "1", "14", "53.8%"]);

  // Sorting never touched the engine: zero messages reached the worker.
  expect(await workerPosts(page)).toBe(postsBefore);
  expect(errors).toEqual([]);
});

test("weekly-review's <Column> children order, title and format the table", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const table = weeklyTrendRegion(page).locator("table");
  await expect(table.getByRole("row")).toHaveCount(11);

  // The fence selects week, region, orders, share; the <Column> list puts
  // region first and titles every header.
  expect(await table.locator("th").allTextContents()).toEqual([
    "Region",
    "Week",
    "Orders",
    "Share of week",
  ]);
  // `share` is a 0–1 ratio; fmt="pct1" renders it with one decimal.
  expect(await firstRowCells(table)).toEqual(["North", "1", "14", "53.8%"]);
  expect(errors).toEqual([]);
});

test("allocation's <Table> sits numeric headers flush over their figures", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${biacDevMutable.url}nested/allocation`);

  const table = tableRegions(page).last().locator("table");
  await expect(table.getByRole("button", { name: "Share" })).toBeVisible();

  expect(Math.abs(await headerOffset(table, "Share"))).toBeLessThanOrEqual(1);
  expect(Math.abs(await headerOffset(table, "Orders"))).toBeLessThanOrEqual(1);
  const channel = table.getByRole("columnheader", { name: "Channel" });
  await expect(channel).toHaveCSS("text-align", "left");
  expect(errors).toEqual([]);
});

test("widget and GFM tables set their figures in tabular numerals", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}nested/allocation`);
  const widgetCell = tableRegions(page).last().locator("tbody td").first();
  await expect(widgetCell).toHaveCSS("font-variant-numeric", "tabular-nums");

  await page.goto(`${biacDevMutable.url}weekly-review`);
  const regionalSplit = page.getByRole("table").filter({
    has: page.getByRole("columnheader", { name: "WoW change" }),
  });
  const gfmCell = regionalSplit.getByRole("cell", { name: "$6,100" });
  await expect(gfmCell).toHaveCSS("font-variant-numeric", "tabular-nums");
  expect(errors).toEqual([]);
});

test("a sorted numeric header keeps its edge over the figures", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  const table = await weeklyReviewWidget(page, biacDevMutable.url, 1280);
  expect(Math.abs(await headerOffset(table, "Orders"))).toBeLessThanOrEqual(1);

  await table.getByRole("button", { name: "Orders" }).click();

  const orders = table.getByRole("columnheader", { name: "Orders" });
  await expect(orders).toHaveAttribute("aria-sort", "descending");
  expect(Math.abs(await headerOffset(table, "Orders"))).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("a numeric header that wraps at 375 px still ends flush over its figures", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  const table = await weeklyReviewWidget(page, biacDevMutable.url, 375);
  // A <button> centres its own lines, so a wrapped label drifts off the
  // column's edge unless the button carries the column's alignment too.
  const label = table.getByRole("button", { name: "Share of week" });
  expect((await label.boundingBox())!.height).toBeGreaterThan(30);

  const offset = await headerOffset(table, "Share of week");
  expect(Math.abs(offset)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("data cell values stay whole at 375 px and the table scrolls inside its box", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${biacDev.url}warehouse`);
  const table = resultTables(page).first();
  await expect(table).toContainText("SO-1005");
  await expect(
    table.locator("tbody tr").first().locator("td").first(),
  ).toHaveCSS("white-space", "nowrap");
  for (const cell of await table.locator("tbody td").all()) {
    await expect(cell).toHaveCSS("white-space", "nowrap");
  }
  const metrics = await table.evaluate((element) => {
    const scroller = element.parentElement;
    if (scroller === null) throw new Error("expected the table scroll box");
    return {
      scrollWidth: scroller.scrollWidth,
      clientWidth: scroller.clientWidth,
      pageOverflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    };
  });
  expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
  expect(metrics.pageOverflow).toBeLessThanOrEqual(0);
  const firstCell = table.locator("tbody tr").first().locator("td").first();
  expect((await firstCell.boundingBox())!.height).toBeLessThan(40);
  expect(errors).toEqual([]);
});

test("the widget pager walks the 39 rows in pages of 10", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  const { widget, table } = await openWeeklyTrendTable(
    page,
    biacDevMutable.url,
  );
  await expect(widget).toContainText("Page 1 of 4 · 39 rows");
  await expect(
    widget.getByRole("button", { name: "First page" }),
  ).toBeDisabled();

  await widget.getByRole("button", { name: "Next page" }).click();
  await expect(widget).toContainText("Page 2 of 4 · 39 rows");
  // Row 11 of the authored order: week 4's middle row (South).
  expect(await firstRowCells(table)).toEqual(["South", "4", "7", "28.0%"]);

  await widget.getByRole("button", { name: "Last page" }).click();
  await expect(widget).toContainText("Page 4 of 4 · 39 rows");
  // Rows 31–39: 9 data rows + the header row.
  await expect(table.getByRole("row")).toHaveCount(10);
  expect(await firstRowCells(table)).toEqual(["North", "11", "7", "24.1%"]);
  await expect(
    widget.getByRole("button", { name: "Next page" }),
  ).toBeDisabled();

  await widget.getByRole("button", { name: "First page" }).click();
  await expect(widget).toContainText("Page 1 of 4 · 39 rows");
  expect(await firstRowCells(table)).toEqual(["North", "1", "14", "53.8%"]);
  expect(errors).toEqual([]);
});

test("the order-grain pager's buttons are at least 24×24", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const pager = tableRegions(page).filter({ hasText: "Page 1 of 36" });
  await expect(pager).toHaveCount(1);
  for (const name of ["First page", "Previous page", "Next page", "Last page"])
    await expectMinTargetSize(pager.getByRole("button", { name }), 24);

  await pager.getByRole("button", { name: "Next page" }).click();
  await expect(
    tableRegions(page).filter({ hasText: "Page 2 of 36" }),
  ).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("?region=Atlantis empties the index page's <Table> with its fence", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}?region=Atlantis`);

  // The param re-runs `orders` to zero rows: the `<Table data="orders" />`
  // and the `<BarChart>`'s empty face each render the shared empty state —
  // the fence opts into `echo` only, so it adds none — and no live table
  // remains on the page.
  await expect(page.getByText("0 rows", { exact: true })).toHaveCount(2);
  await expect(resultTables(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a data name no sql fence declares renders an inline error", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  const indexFile = join(biacDevMutable.projectDir, "pages/index.md");
  writeFileSync(
    indexFile,
    readFileSync(indexFile, "utf8").replace(
      'data="orders"',
      'data="no_such_query"',
    ),
  );
  await page.goto(biacDevMutable.url);

  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("no_such_query");
  await expect(alert).toContainText(
    "no sql fence on this page declares this name",
  );
  // One bad widget must not take down the page: the `orders` fence result
  // still renders beside the error.
  await expect(
    page.getByRole("heading", { name: "Orders overview" }),
  ).toBeVisible();
  await expect(resultTables(page).first().getByRole("row")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("weekly-review's weekly_trend table downloads all 39 rows, in the order shown", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  const widget = weeklyTrendRegion(page);
  await expect(widget.locator("table").getByRole("row")).toHaveCount(11);
  await expectMinTargetSize(
    widget.getByRole("button", { name: "Download CSV" }),
    24,
  );
  const postsBefore = await workerPosts(page);

  const authored = await downloadCsv(page, widget);
  expect(authored.filename).toBe("weekly_trend.csv");
  // Every row, not the 10 on the page: the header plus 39 data rows.
  expect(authored.lines).toHaveLength(40);
  expect(authored.lines[0]).toBe("\ufeffRegion,Week,Orders,Share of week");
  // Raw values: the share is the 0–1 ratio, not the table's "53.8%".
  expect(authored.lines[1]).toMatch(/^North,1,14,0\.538\d*$/);

  await widget.getByRole("button", { name: "Orders" }).click();
  const sorted = await downloadCsv(page, widget);
  expect(sorted.lines).toHaveLength(40);
  // Descending by orders puts week 13 West (22) first, as on screen.
  expect(sorted.lines[1]).toMatch(/^West,13,22,/);

  expect(await workerPosts(page)).toBe(postsBefore);
  expect(errors).toEqual([]);
});

test("a region filter narrows the order_detail download, not weekly_trend's", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review?region=West`);
  const orderDetail = page
    .locator("div.overflow-x-auto", {
      has: page.getByRole("columnheader", { name: "Order ID" }),
    })
    .locator("..");
  await expect(orderDetail).toContainText("140 rows");

  const { filename, lines } = await downloadCsv(page, orderDetail);
  expect(filename).toBe("order_detail.csv");
  expect(lines).toHaveLength(141);
  const header = lines[0]?.replace("\ufeff", "").split(",") ?? [];
  const region = header.indexOf("Region");
  expect(region).toBeGreaterThanOrEqual(0);
  const regions = lines.slice(1).map((line) => line.split(",")[region]);
  expect(new Set(regions)).toEqual(new Set(["West"]));

  // weekly_trend has no region clause, so the same URL leaves it whole.
  const trend = await downloadCsv(page, weeklyTrendRegion(page));
  expect(trend.lines).toHaveLength(40);
  expect(errors).toEqual([]);
});

/**
 * The order table's own column filter: `Filter orders` narrows the fence
 * through the page-filter pipeline, so the pager total, the visible rows and
 * the CSV all follow the narrowed set, and the URL restores it on reload.
 */
test("weekly-review's order table narrows by column and downloads only its rows", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const widget = tableRegions(page).filter({ hasText: "Order ID" }).last();
  const table = widget.locator("table");
  await expect(table.getByRole("row")).toHaveCount(11);

  await page.getByRole("button", { name: "Filter orders" }).click();
  const popup = page.getByRole("dialog", { name: "Filter orders columns" });
  await page.locator('button[aria-label="Region"]').click();
  await popup.getByRole("button", { name: /^West/ }).click();
  await popup.getByRole("button", { name: /^North/ }).click();
  await popup.getByRole("button", { name: "Apply" }).click();

  await expect(
    page.getByRole("button", { name: "Remove Region filter" }),
  ).toBeVisible();
  const footer = widget.getByText(/· [\d,]+ rows/);
  await expect(footer).not.toContainText("355 rows");
  const total = totalRows(await footer.textContent());
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThan(355);

  const regions = await table
    .locator("tbody tr td:nth-child(3)")
    .allTextContents();
  expect(regions.length).toBeGreaterThan(0);
  expect(regions.every((region) => ["West", "North"].includes(region))).toBe(
    true,
  );

  const param = new URL(page.url()).searchParams.get("orders_filter");
  expect(param).not.toBeNull();
  expect(JSON.parse(param!)).toEqual({
    conditions: [{ column: "region", kind: "text", values: ["West", "North"] }],
  });

  const { filename, lines } = await downloadCsv(page, widget);
  expect(filename).toBe("order_detail.csv");
  expect(lines).toHaveLength(total + 1);
  for (const line of lines.slice(1)) {
    expect(["West", "North"]).toContain(line.split(",")[2]);
  }

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Remove Region filter" }),
  ).toBeVisible();
  const restored = tableRegions(page).filter({ hasText: "Order ID" }).last();
  await expect(restored.getByText(/· [\d,]+ rows/)).toContainText(
    `${total} rows`,
  );

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(restored.getByText(/· [\d,]+ rows/)).toContainText("355 rows");
  expect(new URL(page.url()).searchParams.has("orders_filter")).toBe(false);
  expect(errors).toEqual([]);
});

/** The row total in a pager caption ("Page 1 of 36 · 355 rows"). */
function totalRows(text: string | null): number {
  const match = text?.match(/· ([\d,]+) rows/);
  if (!match) throw new Error(`no row total in "${text}"`);
  return Number(match[1]!.replaceAll(",", ""));
}

test("a reader's hidden, reordered and resized columns survive a reload", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  const widget = tableRegions(page).filter({ hasText: "Order ID" }).last();
  const table = widget.locator("table");
  await expect(
    table.getByRole("columnheader", { name: "Order ID" }),
  ).toBeVisible();
  expect(await table.locator("th").allTextContents()).toEqual([
    "Order ID",
    "Order Date",
    "Region",
    "Amount",
  ]);

  await widget.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("checkbox", { name: "Region" }).uncheck();
  await page.getByRole("button", { name: "Move Amount up" }).click();
  await page.getByRole("button", { name: "Move Amount up" }).click();
  await page.keyboard.press("Escape");

  const divider = table.getByRole("separator", {
    name: "Resize Order Date column",
  });
  await divider.focus();
  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press("ArrowRight");
  }

  expect(await table.locator("th").allTextContents()).toEqual([
    "Order ID",
    "Amount",
    "Order Date",
  ]);
  await expect(divider).toHaveAttribute("aria-valuenow", "108");
  const orderDateWidth = Math.round(
    (await table.locator("th").nth(2).boundingBox())?.width ?? 0,
  );
  expect(orderDateWidth).toBe(108);

  await page.reload();
  const reloaded = tableRegions(page)
    .filter({ hasText: "Order ID" })
    .last()
    .locator("table");
  await expect(
    reloaded.getByRole("columnheader", { name: "Order ID" }),
  ).toBeVisible();
  expect(await reloaded.locator("th").allTextContents()).toEqual([
    "Order ID",
    "Amount",
    "Order Date",
  ]);
  await expect(
    reloaded.getByRole("columnheader", { name: "Region" }),
  ).toHaveCount(0);
  await expect(
    reloaded.getByRole("separator", { name: "Resize Order Date column" }),
  ).toHaveAttribute("aria-valuenow", "108");

  await tableRegions(page)
    .filter({ hasText: "Order ID" })
    .last()
    .getByRole("button", { name: "Columns" })
    .click();
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await reloaded.locator("th").allTextContents()).toEqual([
    "Order ID",
    "Order Date",
    "Region",
    "Amount",
  ]);
  expect(errors).toEqual([]);
});
