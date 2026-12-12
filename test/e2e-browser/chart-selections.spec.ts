import type { Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  instrumentWorkerPosts,
  resultTables,
  test,
  workerPosts,
} from "./dev-server.fixture.js";
import {
  bandFills,
  binCounts,
  binPoint,
  chartHosts,
  chartPoint,
  drawnBars,
  dragAcross,
  fillsByName,
  legendItemPoint,
  openOrdersDashboardCharts,
  openQuarterlyReviewCharts,
  openWeeklyReviewCharts,
  optionAt,
  seriesFills,
  seriesNames,
} from "./echart-hosts.js";

test.beforeEach(async ({ page }) => {
  // The selection tests assert a gesture's re-query reached the worker.
  await instrumentWorkerPosts(page);
});

/**
 * The order_id table — the `order_detail` `<Table>` widget; its fence opts
 * into no `display` — same shape as `filter-inputs.spec.ts`'s helper.
 */
function orderDetailTable(page: Page) {
  return page
    .locator("div.overflow-x-auto", {
      has: page.getByRole("columnheader", { name: "Order ID" }),
    })
    .locator("..");
}

/**
 * The region_week `<Table>` in the Order-mix tabs, identified by its own
 * `Revenue` header: the region pivot below the tabs pages 13 rows too, so a
 * page-wide caption count no longer names one table.
 */
function regionWeekPager(page: Page) {
  return page.locator("div.py-2").filter({
    has: page.locator("th", { hasText: "Revenue" }),
  });
}

test("a bar click cross-filters the region consumers while the bar chart holds its rows", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDev.url);
  const posts = await workerPosts(page);

  // Baseline: three bars; two pagers read "39 rows" — the region_week
  // and weekly_trend <Table>s — while the pivot below the tabs pages 13.
  expect((await optionAt(page, 0)).series[0]?.data).toHaveLength(3);
  await expect(page.getByText("Page 1 of 4 · 39 rows")).toHaveCount(2);
  await expect(regionWeekPager(page)).toContainText("Page 1 of 4 · 39 rows");

  await chartHosts(page).nth(0).scrollIntoViewIfNeeded();
  const westBar = await chartPoint(page, 0, [0, 3000]);
  await page.mouse.click(westBar.x, westBar.y);

  // The publisher's own clause skips it — all three bars hold — while
  // every filters={["region"]} consumer re-queries: the scatter keeps
  // only West's 13 weeks, the keepMounted region_week <Table> pages "13
  // rows", and order_detail pages down to West's 140 rows; the unfiltered
  // weekly_trend <Table> keeps its 39.
  const bar = await optionAt(page, 0);
  expect(bar.xAxis[0]?.data).toEqual(["West", "North", "South"]);
  expect(bar.series[0]?.data).toHaveLength(3);
  await expect
    .poll(async () => (await optionAt(page, 1)).series.map((s) => s.name))
    .toEqual(["West"]);
  expect((await optionAt(page, 1)).series[0]?.data).toHaveLength(13);
  await expect(page.getByText("Page 1 of 4 · 39 rows")).toHaveCount(1);
  await expect(regionWeekPager(page)).toContainText("Page 1 of 2 · 13 rows");
  await expect(page.getByText("Page 1 of 14 · 140 rows")).toHaveCount(1);

  // Session state — the URL stays bare — and the consumers' re-query did
  // reach the worker.
  await expect(page).toHaveURL(/weekly-review$/);
  expect(await workerPosts(page)).toBeGreaterThan(posts);

  // Clicking the same bar clears: every consumer re-queries unfiltered.
  await page.mouse.click(westBar.x, westBar.y);
  await expect
    .poll(async () => (await optionAt(page, 1)).series.map((s) => s.name))
    .toEqual(["North", "South", "West"]);
  await expect(page.getByText("Page 1 of 4 · 39 rows")).toHaveCount(2);
  await expect(page.getByText("Page 1 of 14 · 140 rows")).toHaveCount(0);
  // The Amount slider's seed followed West's narrower bounds without
  // publishing, so it widens back with them — no stale 43–44 window. The
  // page is scrolled to the chart, so the slider sits behind the docked
  // bar's `Filters` row.
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Minimum" })).toHaveAttribute(
    "aria-valuenow",
    "38",
  );

  expect(errors).toEqual([]);
});

test("a histogram brush cross-filters the amount consumers while the histogram holds its bins", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDev.url);
  const posts = await workerPosts(page);

  // Baseline: 15 bins over amounts 38..44; the order_detail <Table> pages
  // all 355 orders.
  expect((await optionAt(page, 2)).series[0]?.data).toHaveLength(15);
  const table = orderDetailTable(page);
  await expect(table).toHaveCount(1);
  await expect(table).toContainText("· 355 rows");
  const unbrushedFills = (await drawnBars(page, 2)).map((bar) => bar.fill);

  // Drag center-of-bin-0 → center-of-bin-3: the clause spans the covered
  // edges [38, 39.6], narrowing order_detail to the 95 orders under $40.
  await chartHosts(page).nth(2).scrollIntoViewIfNeeded();
  const from = await binPoint(page, 2, 0, 60);
  const to = await binPoint(page, 2, 3, 60);
  await dragAcross(page, from, to);

  // The publisher's own clause skips it — all 15 bins hold — while the
  // amount-filtered order_detail re-queries to the covered rows; the
  // region-filtered scatter is untouched.
  await expect(table).toContainText("· 95 rows");
  expect((await optionAt(page, 2)).series[0]?.data).toHaveLength(15);
  expect((await optionAt(page, 1)).series.map((s) => s.name)).toEqual([
    "North",
    "South",
    "West",
  ]);

  // Session state — the URL stays bare — and the consumers' re-query did
  // reach the worker.
  await expect(page).toHaveURL(/weekly-review$/);
  expect(await workerPosts(page)).toBeGreaterThan(posts);

  // A plain click on the panel clears the brush: order_detail re-queries
  // unfiltered. The pointer settles on bin 10 first, as a person's does, so
  // the bin is hovered — out-of-brush grey — when the brush clears; once the
  // pointer leaves, every bin is back to its unbrushed colour.
  const clear = await binPoint(page, 2, 10, 60);
  await page.mouse.move(clear.x, clear.y, { steps: 8 });
  await expect
    .poll(async () => (await drawnBars(page, 2))[10]?.states)
    .toEqual(["emphasis"]);
  await page.mouse.click(clear.x, clear.y);
  await expect(table).toContainText("· 355 rows");
  await page.mouse.move(clear.x, 0, { steps: 8 });
  await expect
    .poll(async () => (await drawnBars(page, 2)).map((bar) => bar.fill))
    .toEqual(unbrushedFills);

  expect(errors).toEqual([]);
});

/** How many brush areas chart host `index` holds in its echarts model. */
function brushAreaCount(page: Page, index: number): Promise<number> {
  return page.evaluate((i) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      i
    ];
    const chart = (
      host as unknown as {
        echartsInstance?: {
          getModel(): {
            getComponent(type: string): { areas?: unknown[] } | undefined;
          };
        };
      }
    ).echartsInstance;
    if (!chart) throw new Error(`chart host ${i} has no echartsInstance`);
    return chart.getModel().getComponent("brush")?.areas?.length ?? 0;
  }, index);
}

test("a held histogram brush survives the histogram's own re-query when a region is picked", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDev.url);
  const table = orderDetailTable(page);
  await expect(table).toContainText("· 355 rows");
  // Bins 12–13 hold 60 of West's 140 orders and nothing else — the
  // brushed amount clause is what tells the West counts apart.
  await chartHosts(page).nth(2).scrollIntoViewIfNeeded();
  const from = await binPoint(page, 2, 12, 60);
  const to = await binPoint(page, 2, 13, 60);
  await dragAcross(page, from, to);
  await expect(table).toContainText("· 60 rows");
  // Tag the host: a remount (the loading face swapped in) drops the tag.
  await chartHosts(page)
    .nth(2)
    .evaluate((host) => host.setAttribute("data-kept", ""));

  // Scrolled to the histogram, the bar is docked: Region sits behind its
  // `Filters` row.
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("combobox", { name: "Region" }).click();
  await page.getByRole("option", { name: "West" }).click();

  // The region-filtered histogram repaints West's 140 orders on the same
  // mounted canvas; its brush stays held, so order_detail keeps the clause.
  await expect(page).toHaveURL(/region=West/);
  await expect
    .poll(async () =>
      (await optionAt(page, 2)).series
        .flatMap(binCounts)
        .reduce((sum, n) => sum + n, 0),
    )
    .toBe(140);
  await expect(chartHosts(page).nth(2)).toHaveAttribute("data-kept", "");
  await expect(table).toContainText("· 60 rows");
  expect(await brushAreaCount(page, 2)).toBe(1);
  expect(errors).toEqual([]);
});

test("a scatter legend toggle cross-filters the region consumers while the scatter holds its series", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDev.url);
  const posts = await workerPosts(page);
  const table = orderDetailTable(page);

  // Baseline: the scatter plots all three regions; two pagers read
  // "39 rows" and the order_detail <Table> pages all 355 orders.
  expect((await optionAt(page, 1)).series.map((s) => s.name)).toEqual([
    "North",
    "South",
    "West",
  ]);
  await expect(page.getByText("Page 1 of 4 · 39 rows")).toHaveCount(2);
  await expect(table).toContainText("· 355 rows");

  // North off → `region IN ('South', 'West')`: the keepMounted region_week
  // <Table> drops to 26 weeks and order_detail to 235 orders, while the
  // scatter's own clause skips it — every series stays in its option and
  // only the legend's native hide applies.
  const north = await legendItemPoint(page, 1, "North");
  await page.mouse.click(north.x, north.y);
  await expect(page.getByText("Page 1 of 3 · 26 rows")).toHaveCount(1);
  await expect(page.getByText("Page 1 of 4 · 39 rows")).toHaveCount(1);
  await expect(table).toContainText("· 235 rows");
  const scatter = await optionAt(page, 1);
  expect(scatter.series.map((s) => s.name)).toEqual(["North", "South", "West"]);
  expect(scatter.legend[0]?.selected?.North).toBe(false);

  // Session state — the URL stays bare — and the consumers' re-query did
  // reach the worker.
  await expect(page).toHaveURL(/weekly-review$/);
  expect(await workerPosts(page)).toBeGreaterThan(posts);

  // North back on enables every name: the clause clears and every
  // consumer re-queries unfiltered.
  await page.mouse.click(north.x, north.y);
  await expect(page.getByText("Page 1 of 4 · 39 rows")).toHaveCount(2);
  await expect(table).toContainText("· 355 rows");
  expect((await optionAt(page, 1)).legend[0]?.selected?.North).toBe(true);

  expect(errors).toEqual([]);
});

test("a combo bar click cross-filters the quarter table while the combo holds its measures", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openQuarterlyReviewCharts(page, biacDev.url);
  const posts = await workerPosts(page);
  const rows = resultTables(page).first().locator("tbody tr");

  // Baseline: four quarters in the chart, four rows in the table sharing
  // its fence.
  expect((await optionAt(page, 2)).series[0]?.data).toHaveLength(4);
  await expect(rows).toHaveCount(4);

  // Click the Q1 bar: the combo publishes `quarter = Q1` — the clause skips
  // the publishing chart, so all four bars stay — and the table declaring
  // `filters="quarter"` re-queries to the one quarter.
  await chartHosts(page).nth(2).scrollIntoViewIfNeeded();
  const firstQuarter = await chartPoint(page, 2, [0, 600_000]);
  await page.mouse.click(firstQuarter.x, firstQuarter.y);

  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Q1");
  expect((await optionAt(page, 2)).series[0]?.data).toHaveLength(4);

  // Session state — the URL stays bare — and the consumer's re-query did
  // reach the worker.
  await expect(page).toHaveURL(/quarterly-review$/);
  expect(await workerPosts(page)).toBeGreaterThan(posts);

  // Clicking the same bar again clears: the table re-queries unfiltered.
  await page.mouse.click(firstQuarter.x, firstQuarter.y);
  await expect(rows).toHaveCount(4);

  expect(errors).toEqual([]);
});

test("the order-mix donut's legend toggle cross-filters the sessions bar, the treemap and the sankey while the donut holds its shares", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openOrdersDashboardCharts(page, biacDev.url);
  const posts = await workerPosts(page);

  // Baseline: one bar per channel, the funnel's four stages, the treemap's
  // three channel bands and the sankey's twelve edges.
  expect((await optionAt(page, 8)).xAxis[0]?.data).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect(seriesNames((await optionAt(page, 4)).series[0])).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect((await optionAt(page, 5)).series[0]?.links).toHaveLength(12);
  expect(seriesNames((await optionAt(page, 6)).series[0])).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect((await optionAt(page, 7)).series.map((entry) => entry.name)).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);

  // One colour per name, across the whole page: the sankey's channels
  // match the donut's slices, and its stages match the funnel's stages and
  // the treemap's rectangles. The radar's polygons and the polar's bars
  // paint those same channel names.
  const donutFills = fillsByName((await optionAt(page, 2)).series[0]);
  const funnelFills = fillsByName((await optionAt(page, 3)).series[0]);
  const sankeyFills = fillsByName((await optionAt(page, 5)).series[0]);
  const treemapFills = bandFills((await optionAt(page, 4)).series[0]);
  const radarFills = fillsByName((await optionAt(page, 6)).series[0]);
  const polarFills = seriesFills((await optionAt(page, 7)).series);
  for (const [name, color] of donutFills) {
    expect(sankeyFills.get(name)).toBe(color);
    expect(radarFills.get(name)).toBe(color);
    expect(polarFills.get(name)).toBe(color);
  }
  for (const [name, color] of funnelFills) {
    expect(sankeyFills.get(name)).toBe(color);
    expect(treemapFills.get(name)).toBe(color);
  }

  // Marketplace off → `channel IN ('Direct', 'Partner')`: the sessions bar
  // re-queries to the two channels still on while the donut's own clause
  // skips it — every share stays in its option and only the legend's
  // native hide applies.
  const marketplace = await legendItemPoint(page, 2, "Marketplace");
  await page.mouse.click(marketplace.x, marketplace.y);
  await expect
    .poll(async () => (await optionAt(page, 8)).xAxis[0]?.data)
    .toEqual(["Direct", "Partner"]);
  // The treemap and the sankey read `channel` too, so they redraw from the
  // narrowed fence: two bands, and four edges per channel left.
  await expect
    .poll(async () => seriesNames((await optionAt(page, 4)).series[0]))
    .toEqual(["Direct", "Partner"]);
  await expect
    .poll(async () => (await optionAt(page, 5)).series[0]?.links?.length)
    .toBe(8);
  // The radar and the polar read `channel` too: each redraws with the two
  // channels still on, over the same four stages.
  await expect
    .poll(async () => seriesNames((await optionAt(page, 6)).series[0]))
    .toEqual(["Direct", "Partner"]);
  await expect
    .poll(async () =>
      (await optionAt(page, 7)).series.map((entry) => entry.name),
    )
    .toEqual(["Direct", "Partner"]);
  expect((await optionAt(page, 6)).radar?.[0]?.indicator).toHaveLength(4);
  expect((await optionAt(page, 7)).angleAxis?.[0]?.data).toHaveLength(4);
  expect(seriesNames((await optionAt(page, 5)).series[0])).toEqual([
    "Direct",
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
    "Partner",
  ]);
  const donut = await optionAt(page, 2);
  expect(seriesNames(donut.series[0])).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect(donut.legend[0]?.selected?.Marketplace).toBe(false);
  expect(seriesNames((await optionAt(page, 3)).series[0])).toEqual([
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
  ]);

  // The names still drawn keep the colour they had before the toggle:
  // Partner stays the donut's third slice, and each stage stays the
  // funnel's own colour, in the sankey and in the treemap.
  const narrowedSankey = fillsByName((await optionAt(page, 5)).series[0]);
  const narrowedTreemap = bandFills((await optionAt(page, 4)).series[0]);
  const narrowedRadar = fillsByName((await optionAt(page, 6)).series[0]);
  const narrowedPolar = seriesFills((await optionAt(page, 7)).series);
  for (const [name, color] of donutFills) {
    if (name === "Marketplace") continue;
    expect(narrowedSankey.get(name)).toBe(color);
    expect(narrowedRadar.get(name)).toBe(color);
    expect(narrowedPolar.get(name)).toBe(color);
  }
  for (const [name, color] of funnelFills) {
    expect(narrowedSankey.get(name)).toBe(color);
    expect(narrowedTreemap.get(name)).toBe(color);
  }

  // Session state — the URL stays bare — and the consumers' re-query did
  // reach the worker.
  await expect(page).toHaveURL(/orders-dashboard$/);
  expect(await workerPosts(page)).toBeGreaterThan(posts);

  // Marketplace back on enables every name: the clause clears and the
  // sessions bar, the treemap and the sankey re-query unfiltered.
  await page.mouse.click(marketplace.x, marketplace.y);
  await expect
    .poll(async () => (await optionAt(page, 8)).xAxis[0]?.data)
    .toEqual(["Direct", "Marketplace", "Partner"]);
  await expect
    .poll(async () => seriesNames((await optionAt(page, 4)).series[0]))
    .toEqual(["Direct", "Marketplace", "Partner"]);
  await expect
    .poll(async () => (await optionAt(page, 5)).series[0]?.links?.length)
    .toBe(12);
  await expect
    .poll(async () => seriesNames((await optionAt(page, 6)).series[0]))
    .toEqual(["Direct", "Marketplace", "Partner"]);
  await expect
    .poll(async () =>
      (await optionAt(page, 7)).series.map((entry) => entry.name),
    )
    .toEqual(["Direct", "Marketplace", "Partner"]);
  expect((await optionAt(page, 2)).legend[0]?.selected?.Marketplace).toBe(true);

  expect(errors).toEqual([]);
});
