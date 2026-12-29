import type { Page } from "@playwright/test";
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { rewriteUntilServerLogs } from "../lib/write-until-logged.js";
import {
  collectConsoleErrors,
  expect,
  test,
  urlParam,
} from "./dev-server.fixture.js";
import { openWeeklyReview, pickWeeklyReviewRegion } from "./weekly-review.js";

/**
 * The shipped `data/orders.parquet`'s first 100 rows, 20 of them West —
 * written by duckdb-wasm's node bindings with
 * `COPY (FROM 'data/orders.parquet' LIMIT 100) TO '…' (FORMAT parquet)`.
 * Smaller than the original, so a reader that kept the old file's size
 * would look for the footer past the new end.
 */
const FIRST_100_ORDERS = join(
  import.meta.dirname,
  "fixtures/orders-first-100.parquet",
);
const WEST_IN_FIRST_100 = "20.0";

/** The served path `biac dev` names when it refreshes the file. */
const ORDERS_DATA_PATH = "data/orders.parquet";

/** The "Quarter orders" `<BigValue>` figure on /weekly-review. */
function quarterOrders(page: Page) {
  return page
    .locator("[data-kpi]")
    .filter({ has: page.getByText("Quarter orders", { exact: true }) })
    .locator("[data-kpi-value]");
}

test("rewriting a data file a page reads refreshes its figures in place, keeping filters", async ({
  page,
  biacDevMutable,
}) => {
  // Arrange
  const errors = collectConsoleErrors(page);
  await openWeeklyReview(page, biacDevMutable.url);
  const region = await pickWeeklyReviewRegion(page, "West");
  await expect(quarterOrders(page)).toHaveText("140");
  await page.evaluate(() => ((window as { __mark?: number }).__mark = 1));

  // Act: the dev server acknowledges the copy with a `data update` line before
  // the figures are read. A copy that lands inside the watcher's change throttle
  // is written again, so a refresh the page could have missed is never waited
  // for blindly.
  await rewriteUntilServerLogs({
    rewrite: () =>
      copyFileSync(
        FIRST_100_ORDERS,
        join(biacDevMutable.projectDir, ORDERS_DATA_PATH),
      ),
    log: biacDevMutable.log,
    loggedPath: ORDERS_DATA_PATH,
    attemptMs: 3_000,
    timeoutMs: 20_000,
  });

  // Assert: the figure re-queries against the new rows with no reload.
  await expect(quarterOrders(page)).toHaveText(WEST_IN_FIRST_100, {
    timeout: 15_000,
  });
  expect(
    await page.evaluate(() => (window as { __mark?: number }).__mark),
  ).toBe(1);
  expect(urlParam(page, "region")).toBe("West");
  await expect(region).toHaveText("West");
  expect(errors).toEqual([]);
});
