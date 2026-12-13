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

test("a region click narrows the page's table to that country, and a second click clears it", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(new URL("revenue-map", biacDev.url).href);
  await expect(readyCharts(page)).toHaveCount(2);

  // Baseline: the choropleth paints Brazil's revenue, the table pages
  // every country the fence returns.
  const map = await optionAt(page, 0);
  expect(map.series[0]?.type).toBe("map");
  expect(paintedValue(map, "Brazil")).toBe(486000);
  const table = resultTables(page).first();
  await expect(table.locator("tbody tr")).toHaveCount(10);

  // Click Brazil — a large shape, so the click lands well inside it.
  const brazil = await chartPoint(page, 0, [-53, -10], SERIES);
  await page.mouse.click(brazil.x, brazil.y);

  // The table reads the clause; the map keeps its own rows.
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody tr").first()).toContainText("Brazil");
  expect(paintedValue(await optionAt(page, 0), "Germany")).toBe(442000);

  // Clicking the held region again clears the clause.
  const again = await chartPoint(page, 0, [-53, -10], SERIES);
  await page.mouse.click(again.x, again.y);
  await expect(table.locator("tbody tr")).toHaveCount(10);

  expect(errors).toEqual([]);
});
