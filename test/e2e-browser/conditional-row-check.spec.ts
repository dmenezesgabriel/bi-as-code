import type { Page } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { openWeeklyReview } from "./weekly-review.js";

/**
 * The `<Conditional>` row check on weekly-review, driven as a reader does:
 * the branch counts the `order_detail` fence under the region search, so a
 * search that matches nothing gives way to the `<Else>` notice and clearing
 * the box brings the callout back.
 */

const FOUND = "The search found rows";
const MISSING = "No region matches your search";

/** The callout the matched branch shows. */
function foundNotice(page: Page) {
  return page.getByRole("note").filter({ hasText: FOUND });
}

/** The notice the `<Else>` branch shows. */
function missingNotice(page: Page) {
  return page.getByRole("note").filter({ hasText: MISSING });
}

test("the row check swaps to its <Else> notice when the region search matches nothing", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReview(page, biacDev.url, { heading: true });

  await expect(foundNotice(page)).toBeVisible();
  await expect(missingNotice(page)).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Search regions" }).fill("zzz");

  await expect(missingNotice(page)).toBeVisible();
  await expect(foundNotice(page)).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Search regions" }).fill("");

  await expect(foundNotice(page)).toBeVisible();
  await expect(missingNotice(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});
