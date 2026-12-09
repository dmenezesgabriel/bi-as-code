import type { Locator, Page } from "@playwright/test";
import { expect, resultTables } from "./dev-server.fixture.js";

/**
 * The Overview KPI `<Row>` — the only `flex-wrap` container holding the
 * "Quarter revenue" BigValue (exact match: the Takeaways Note reads
 * "quarter revenue, all regions").
 *
 * @example
 * await kpiRow(page).locator("> *").count(); // 3
 */
export function kpiRow(page: Page): Locator {
  return page
    .locator("div.flex.flex-wrap")
    .filter({ has: page.getByText("Quarter revenue", { exact: true }) });
}

export interface OpenWeeklyReviewOptions {
  /** Resize before navigating — a layout assertion measures this size. */
  readonly viewport?: { readonly width: number; readonly height: number };
  /** Wait for the page's `<h1>Weekly review</h1>`. */
  readonly heading?: boolean;
  /** Wait until the named combobox has its options and accepts a pick. */
  readonly combobox?: string;
  /** Wait until the named slider is drawn. */
  readonly slider?: string;
  /** Wait for this many live result tables, each with its headers. */
  readonly resultTables?: number;
}

/**
 * Opens `/weekly-review` and waits for the surface a test is about to read.
 * The page is the example project's densest screen; every spec that drives
 * it needs the same navigation, and the wait that proves it rendered is the
 * one thing a caller must not restate from memory.
 *
 * @example
 * await openWeeklyReview(page, biacDev.url, {
 *   viewport: { width: 1280, height: 720 },
 *   combobox: "Region",
 *   resultTables: 3,
 * });
 */
export async function openWeeklyReview(
  page: Page,
  url: string,
  options: OpenWeeklyReviewOptions = {},
): Promise<void> {
  const base = url.endsWith("/") ? url.slice(0, -1) : url;
  if (options.viewport !== undefined)
    await page.setViewportSize(options.viewport);
  await page.goto(`${base}/weekly-review`);
  if (options.heading === true) {
    await expect(
      page.getByRole("heading", { level: 1, name: "Weekly review" }),
    ).toBeVisible();
  }
  if (options.combobox !== undefined) {
    await expect(
      page.getByRole("combobox", { name: options.combobox }),
    ).toBeEnabled();
  }
  if (options.slider !== undefined) {
    await expect(
      page.getByRole("slider", { name: options.slider }),
    ).toBeVisible();
  }
  if (options.resultTables !== undefined) {
    await expect(resultTables(page)).toHaveCount(options.resultTables);
  }
}

/**
 * Picks `name` in weekly-review's Region dropdown once its options load.
 * The trigger is disabled until the option query answers, and a click that
 * lands before then retries with a different scroll alignment — which can
 * scroll the docked bar and hide the dropdown being clicked.
 *
 * @example
 * const region = await pickWeeklyReviewRegion(page, "West");
 */
export async function pickWeeklyReviewRegion(
  page: Page,
  name: string,
): Promise<Locator> {
  const region = page.getByRole("combobox", { name: "Region" });
  await expect(region).toBeEnabled();
  await region.click();
  await page.getByRole("option", { name }).click();
  return region;
}
