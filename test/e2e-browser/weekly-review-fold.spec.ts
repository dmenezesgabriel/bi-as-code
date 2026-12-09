import type { Locator } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { openWeeklyReviewCharts } from "./echart-hosts.js";
import { kpiRow } from "./weekly-review.js";

// The first screen the design promises a desktop reader: every KPI and the
// page's primary visualization (the region bar chart) without scrolling.
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };

/** The viewport-space bottom edge of `locator`'s first box, in CSS px. */
async function boxBottom(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("expected a rendered box");
  return Math.round(box.y + box.height);
}

test("a 1440×900 reader sees every KPI and the primary chart without scrolling", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize(DESKTOP);

  // Act
  await openWeeklyReviewCharts(page, biacDev.url);

  // Assert — polled: the figure reserves its box once its query lands.
  const primaryChart = page.getByRole("figure", {
    name: "Revenue by region",
  });
  await expect
    .poll(() => boxBottom(primaryChart))
    .toBeLessThanOrEqual(DESKTOP.height);
  expect(await boxBottom(kpiRow(page))).toBeLessThanOrEqual(DESKTOP.height);
  expect(errors).toEqual([]);
});

test("the first screen never scrolls sideways at 375×812", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize(PHONE);

  // Act
  await page.goto(`${biacDev.url}weekly-review`);
  await expect(page.locator("main > h1")).toBeVisible();

  // Assert
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
