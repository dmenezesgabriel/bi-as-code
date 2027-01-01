import type { Locator, Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
  urlParam,
  type BiacDev,
} from "./dev-server.fixture.js";
import { expectMinTargetSize } from "./target-size.js";

/**
 * The grid demo page: `order_segments` holds nine region × segment rows, so
 * the region column sums to North $31,050, South $12,580, West $43,020 and
 * East $22,455, and the segment column to Enterprise, Consumer and Small
 * business. South holds no Enterprise row and North no Consumer row, which
 * is what makes the columns narrow each other.
 */

const GRID_PARAM = "segments";

/** Opens the demo page and waits until both columns' aggregates have landed. */
async function openGrid(
  page: Page,
  biacDev: BiacDev,
  query = "",
): Promise<Locator> {
  await page.goto(`${biacDev.url}dimension-grid/${query}`);
  await expect(page.locator("main [role=status]")).toHaveCount(0);
  const grid = page.locator("main [data-dimension-grid]");
  const region = grid.getByRole("group", { name: "Region" });
  await expect(region).toBeVisible();
  // A column renders skeletons until its own aggregate lands, so the title
  // being visible is not the values being there: wait for the rows too.
  await expect(region.getByRole("button")).not.toHaveCount(0);
  return grid;
}

/** One dimension's column of the grid. */
function column(grid: Locator, name: string): Locator {
  return grid.getByRole("group", { name });
}

/** One value's button in a column, its measure trailing the name. */
function value(columnLocator: Locator, pick: string): Locator {
  return columnLocator.getByRole("button", {
    // Test locator interpolates a fixed test fixture column value.
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
    name: new RegExp(`^${pick}\\b`),
  });
}

/** The data rows the page's table shows under the picks. */
function tableRows(page: Page): Locator {
  return resultTables(page).first().locator("tbody tr");
}

test("shows one column per text dimension, each value with its measure", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const grid = await openGrid(page, biacDev);

  await expect(column(grid, "Segment")).toBeVisible();
  expect(
    await column(grid, "Region").getByRole("button").count(),
  ).toBeGreaterThan(3);
  // The bar is drawn from the column's own top value, and the measure is
  // formatted by `fmt="usd0"`.
  await expect(value(column(grid, "Region"), "West")).toContainText("$43,020");
  await expect(tableRows(page)).toHaveCount(9);
  expect(errors).toEqual([]);
});

test("picking two regions narrows the other column and the table, and writes one param", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const grid = await openGrid(page, biacDev);
  const region = column(grid, "Region");

  await value(region, "West").click();
  await value(region, "South").click();

  await expect(value(region, "West")).toHaveAttribute("aria-pressed", "true");
  await expect(value(region, "South")).toHaveAttribute("aria-pressed", "true");
  // Enterprise exists only for West, Small business only for South, so both
  // stay in the segment column the picks leave.
  const segment = column(grid, "Segment");
  await expect(value(segment, "Enterprise")).toBeVisible();
  await expect(value(segment, "Small business")).toBeVisible();
  await expect(tableRows(page)).toHaveCount(4);
  expect(urlParam(page, GRID_PARAM)).toBe('{"region":["West","South"]}');
  expect(errors).toEqual([]);
});

test("the URL restores the picks, a segment pick drops a region, and each clear narrows or frees the page", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const grid = await openGrid(
    page,
    biacDev,
    `?${GRID_PARAM}=${encodeURIComponent('{"region":["West","South"]}')}`,
  );
  const region = column(grid, "Region");
  const segment = column(grid, "Segment");

  await expect(value(region, "West")).toHaveAttribute("aria-pressed", "true");
  await expect(value(region, "South")).toHaveAttribute("aria-pressed", "true");
  await expect(tableRows(page)).toHaveCount(4);

  // The region column skips its own picks, so it lists the regions the
  // segment pick leaves instead of collapsing onto West and South.
  await value(segment, "Enterprise").click();
  await expect(value(region, "North")).toBeVisible();
  await expect(value(region, "South")).toHaveCount(0);
  await expect(tableRows(page)).toHaveCount(1);

  await page.getByRole("button", { name: "Clear Region" }).click();
  await expect(value(region, "East")).toBeVisible();
  await expect(value(region, "South")).toHaveCount(0);
  await expect(tableRows(page)).toHaveCount(3);
  expect(urlParam(page, GRID_PARAM)).toBe('{"segment":["Enterprise"]}');

  await page.getByRole("button", { name: "Clear Segment" }).click();
  expect(urlParam(page, GRID_PARAM)).toBeNull();
  await expect(value(region, "South")).toBeVisible();
  await expect(tableRows(page)).toHaveCount(9);
  expect(errors).toEqual([]);
});

test("every value row and each column's Clear is a 24 px pointer target", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const grid = await openGrid(page, biacDev);
  const region = column(grid, "Region");
  const rows = region.getByRole("button");

  // The rows stack with no gap between them, so SC 2.5.8's spacing exception
  // cannot apply: each row's own box has to reach 24 px.
  await expectMinTargetSize(rows.first(), 24);
  await expectMinTargetSize(rows.last(), 24);

  await value(region, "West").click();
  await expectMinTargetSize(
    page.getByRole("button", { name: "Clear Region" }),
    24,
  );
  expect(errors).toEqual([]);
});

test("a pick leaves the columns aligned and the page where it was", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const grid = await openGrid(page, biacDev);
  const firstRowTop = async (name: string) =>
    (await column(grid, name).locator("ul li button").first().boundingBox())?.y;
  const tableTop = async () =>
    (await resultTables(page).first().boundingBox())?.y;
  const before = {
    region: await firstRowTop("Region"),
    segment: await firstRowTop("Segment"),
    table: await tableTop(),
  };

  await value(column(grid, "Region"), "West").click();
  await expect(
    page.getByRole("button", { name: "Clear Region" }),
  ).toBeVisible();

  // The Clear slot is reserved in every column, so one column gaining the
  // button neither drops its own rows below its neighbour's nor moves the
  // table under it.
  expect(await firstRowTop("Region")).toBe(await firstRowTop("Segment"));
  expect(await firstRowTop("Region")).toBe(before.region);
  expect(await firstRowTop("Segment")).toBe(before.segment);
  expect(await tableTop()).toBe(before.table);
  expect(errors).toEqual([]);
});

test("a 375 px screen shows every value and measure without sideways scrolling", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const grid = await openGrid(page, biacDev);
  const fit = await grid.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    clipped: [...el.querySelectorAll("ul li button")].filter(
      (button) =>
        button.getBoundingClientRect().right >
        el.getBoundingClientRect().right + 0.5,
    ).length,
  }));

  expect(fit.scrollWidth).toBe(fit.clientWidth);
  expect(fit.clipped).toBe(0);
  expect(errors).toEqual([]);
});
