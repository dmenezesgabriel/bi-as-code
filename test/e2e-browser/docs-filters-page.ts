import type { Page } from "@playwright/test";
import { expect, resultTables } from "./dev-server.fixture.js";

/**
 * The docs' filters-and-URLs page narrowed by `?island=Dream`: the Island
 * dropdown names the pick and the first result table holds its two rows of
 * the five island × species pairs.
 *
 * @example
 * await page.goto(`${biacDev.url}/filters/filters-and-urls?island=Dream`);
 * const { island, rows } = await expectDreamIslandNarrowed(page);
 */
export async function expectDreamIslandNarrowed(page: Page) {
  const island = page.getByRole("combobox", { name: "Island" }).first();
  const rows = resultTables(page).first().locator("tbody tr");
  await expect(island).toHaveText("Dream");
  await expect(rows).toHaveCount(2);
  return { island, rows };
}
