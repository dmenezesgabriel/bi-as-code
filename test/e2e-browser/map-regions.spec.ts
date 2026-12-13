import type { Locator, Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
} from "./dev-server.fixture.js";
import { chartPoint, optionAt, readyCharts } from "./echart-hosts.js";
import type { AppliedOption } from "./echart-hosts.js";

/** A map series converts its own projection, not the cartesian axes. */
const SERIES = { seriesIndex: 0 } as const;

/** The country a map datum paints, by its feature name. */
function paintedValue(option: AppliedOption, country: string): unknown {
  const data = option.series[0]?.data as { name?: string; value?: unknown }[];
  return data?.find((item) => item.name === country)?.value;
}

/**
 * Clicks Brazil on the choropleth. The map is scrolled into view first: the
 * filter bar grows when a clause lands, and at a 720 px viewport the region
 * can sit below the fold a second click would otherwise miss.
 */
async function clickBrazil(page: Page): Promise<void> {
  await page.locator("[data-echarts-theme]").first().scrollIntoViewIfNeeded();
  const brazil = await chartPoint(page, 0, [-53, -10], SERIES);
  await page.mouse.click(brazil.x, brazil.y);
}

/** Opens the demo page with both charts ready; returns its results table. */
async function openRevenueMap(page: Page, baseUrl: string): Promise<Locator> {
  await page.goto(new URL("revenue-map", baseUrl).href);
  await expect(readyCharts(page)).toHaveCount(2);
  return resultTables(page).first();
}

test("a region click narrows the page's table to that country, and a second click clears it", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const table = await openRevenueMap(page, biacDev.url);

  // Baseline: the choropleth paints Brazil's revenue, the table pages
  // every country the fence returns.
  const map = await optionAt(page, 0);
  expect(map.series[0]?.type).toBe("map");
  expect(paintedValue(map, "Brazil")).toBe(486000);
  await expect(table.locator("tbody tr")).toHaveCount(10);

  // Click Brazil — a large shape, so the click lands well inside it.
  await clickBrazil(page);

  // The table reads the clause; the map keeps its own rows.
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody tr").first()).toContainText("Brazil");
  expect(paintedValue(await optionAt(page, 0), "Germany")).toBe(442000);

  // The filter bar names the clause, so the gesture is never invisible.
  await expect(page.getByText("Chart · country = Brazil")).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Clear chart selection country = Brazil",
    }),
  ).toBeVisible();

  // Clicking the held region again clears the clause and its chip.
  await clickBrazil(page);
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await expect(page.getByText("Chart · country = Brazil")).toBeHidden();

  expect(errors).toEqual([]);
});

test("the filter bar clears a region's clause in one click", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const table = await openRevenueMap(page, biacDev.url);

  await clickBrazil(page);
  await expect(table.locator("tbody tr")).toHaveCount(1);

  await page
    .getByRole("button", { name: "Clear chart selection country = Brazil" })
    .click();
  await expect(table.locator("tbody tr")).toHaveCount(10);

  expect(errors).toEqual([]);
});
