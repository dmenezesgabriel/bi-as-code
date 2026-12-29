import type { Page, TestInfo } from "@playwright/test";
import {
  collectConsoleErrors,
  collectWorkerConsoleLines,
  expect,
  resultTables,
  sliderThumbBox,
  test,
} from "./dev-server.fixture.js";
import { binCounts, binPoint, chartHosts, optionAt } from "./echart-hosts.js";
import {
  activityCount,
  countPaints,
  heldAnswers,
  holdNextAnswer,
  installCrossfilterProbe,
  pageNow,
  readProbe,
  summarizeQueries,
  waitForSettled,
} from "./crossfilter-probe.js";
import {
  abandonScalePageQueries,
  drag,
  expectAbandonedQueriesPostedNothingLate,
  openScalePage,
  SCALE_PAGE_CHARTS,
} from "./crossfilter-gestures.js";

const CHARTS = SCALE_PAGE_CHARTS;
const FLIGHTS = 200_000;

// chromium-headless-shell (the project default) crashes its renderer
// ("Target crashed") within ~4 slider publishes of 200k-row re-queries
// while the JS heap stays flat (~210 MB); Chrome's new headless — the build
// users run — completes the same 60-step drag. Reproduced 2026-10-09 with
// and without scripts/run-capped.sh.
test.use({ channel: "chromium" });

test.beforeEach(async ({ page }) => {
  await installCrossfilterProbe(page);
});

/** Bar total per histogram — each bin's count summed. */
async function barTotals(page: Page): Promise<number[]> {
  const totals: number[] = [];
  for (const index of CHARTS.keys()) {
    const series = (await optionAt(page, index)).series[0];
    const counts = series ? binCounts(series) : [];
    totals.push(counts.reduce((sum, c) => sum + c, 0));
  }
  return totals;
}

/**
 * The gesture's measurements: queries per chart from press to settle,
 * paints per chart during the drag, and release → last paint. Attached
 * as JSON and logged as one structured line for before/after comparison.
 */
async function recordGesture(
  page: Page,
  testInfo: TestInfo,
  gesture: string,
  marks: { down: number; up: number },
) {
  await waitForSettled(page);
  const settled = await pageNow(page);
  const probe = await readProbe(page);
  const { paints, publishes } = probe;
  const afterRelease = paints.filter((p) => p.t > marks.up).map((p) => p.t);
  const report = {
    gesture,
    dragMs: Math.round(marks.up - marks.down),
    urlWrites: publishes.filter((t) => t >= marks.down && t <= marks.up).length,
    queries: summarizeQueries(probe, CHARTS, marks.down, settled),
    paintsDuringDrag: countPaints(paints, CHARTS, marks.down, marks.up),
    releaseToSettledMs: Math.round(
      Math.max(marks.up, ...afterRelease) - marks.up,
    ),
  };
  console.log(JSON.stringify({ event: "crossfilter-scale", ...report }));
  await testInfo.attach(`${gesture}.json`, {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });
  return report;
}

test("the helper fences render nothing while their histograms draw every row", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openScalePage(page, biacDev.url);

  // Named fences without `echo`/`display` still run and feed the slider
  // and histograms, but put neither code nor a result table on the page.
  expect(await barTotals(page)).toEqual([FLIGHTS, FLIGHTS, FLIGHTS]);
  await expect(page.locator("pre.shiki")).toHaveCount(0);
  await expect(resultTables(page)).toHaveCount(0);
  await expect(page.getByText(/^Page 1 of/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("every histogram names its figure, with the unit in its subtitle", async ({
  page,
  biacDev,
}) => {
  await openScalePage(page, biacDev.url);

  for (const [title, subtitle] of [
    ["Arrival delay", "Flights per bin, minutes"],
    ["Flight distance", "Flights per bin, miles"],
    ["Departure time", "Flights per bin, hour of day"],
  ] as const) {
    const figure = page.getByRole("figure", { name: title });
    await expect(figure.getByText(subtitle, { exact: true })).toBeVisible();
    await expect(figure.locator("[data-echarts-ready]")).toHaveCount(1);
  }
});

test("a slider drag over 200k rows settles every histogram on the released range", async ({
  page,
  biacDev,
}, testInfo) => {
  const errors = collectConsoleErrors(page);
  await openScalePage(page, biacDev.url);
  expect(await barTotals(page)).toEqual([FLIGHTS, FLIGHTS, FLIGHTS]);

  const minimum = await sliderThumbBox(page, "Minimum");
  const maximum = await sliderThumbBox(page, "Maximum");
  const y = maximum.y + maximum.height / 2;
  const from = { x: maximum.x + maximum.width / 2, y };
  const to = { x: minimum.x + (maximum.x - minimum.x) * 0.3, y };
  const marks = await drag(page, from, to, 60, 2);
  const report = await recordGesture(page, testInfo, "slider", marks);

  await expect(page).toHaveURL(/[?&]distance=/);
  // The slider is its own source, so no histogram is skipped: all three
  // read the same narrowed row set.
  const totals = await barTotals(page);
  expect(new Set(totals).size).toBe(1);
  expect(totals[0]).toBeGreaterThan(0);
  expect(totals[0]).toBeLessThan(FLIGHTS);
  // Latest-wins dispatch: a publish waits for the in-flight re-queries
  // instead of abandoning them, so every issued query completes.
  for (const label of CHARTS) {
    expect(report.queries[label]?.issued).toBeGreaterThan(0);
    expect(report.queries[label]?.abandoned).toBe(0);
  }
  expect(errors).toEqual([]);
});

test("a brush drag over 200k rows re-queries only the other histograms", async ({
  page,
  biacDev,
}, testInfo) => {
  const errors = collectConsoleErrors(page);
  await openScalePage(page, biacDev.url);
  await chartHosts(page).first().scrollIntoViewIfNeeded();

  // Brush the delay histogram from its first bin rightwards in steps, the
  // echarts brush's own 150 ms throttle pacing the publishes.
  const from = await binPoint(page, 0, 0, 100);
  const to = await binPoint(page, 0, 12, 100);
  const marks = await drag(page, from, to, 30, 2);
  const report = await recordGesture(page, testInfo, "brush", marks);

  // Cross-filter skip: the brushed chart keeps its rows and never re-queries.
  expect(report.queries.delay?.issued).toBe(0);
  expect(report.queries.distance?.issued).toBeGreaterThan(0);
  expect(report.queries.time?.issued).toBeGreaterThan(0);
  const [delay, distance, time] = await barTotals(page);
  expect(delay).toBe(FLIGHTS);
  expect(distance).toBe(time);
  expect(distance).toBeLessThan(FLIGHTS);
  expect(errors).toEqual([]);
});

test("the settle wait waits out a query the worker answers late", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openScalePage(page, biacDev.url);

  // One chart's worker answers 2.5 s late: its query stays open while the
  // other connections have already ended, which is the busy state a starved
  // worker creates on a loaded host. A settle read off "the last lifecycle
  // event was an end" returns during that gap and the histogram's rows land
  // afterwards.
  await holdNextAnswer(page, "distance", 2500);
  const minimum = await sliderThumbBox(page, "Minimum");
  const y = minimum.y + minimum.height / 2;
  await drag(
    page,
    { x: minimum.x + minimum.width / 2, y },
    { x: minimum.x + minimum.width / 2 + 2, y },
    2,
    2,
  );
  await expect.poll(() => heldAnswers(page), { timeout: 10_000 }).toBe(1);

  await waitForSettled(page);
  const settled = await activityCount(page);
  // Longer than the held answer, so a settle that returns during the gap is
  // caught when the late rows land.
  await page.evaluate(
    () => new Promise((resolve) => setTimeout(resolve, 3000)),
  );

  // Settled means nothing begins after the wait returned: no request, answer
  // or paint, and every histogram already reads the released range.
  expect(await activityCount(page)).toBe(settled);
  const totals = await barTotals(page);
  expect(new Set(totals).size).toBe(1);
  expect(totals[0]).toBeLessThan(FLIGHTS);
  expect(errors).toEqual([]);
});

test("leaving the page mid-query posts nothing for a disconnected connection", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  const workerLines = collectWorkerConsoleLines(page);

  await abandonScalePageQueries(page, biacDev.url);

  await expectAbandonedQueriesPostedNothingLate(page);
  expect(workerLines).toEqual([]);
  expect(errors).toEqual([]);
});
