import type { Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  expectNoNewWorkerPosts,
  instrumentWorkerPosts,
  test,
  testBadRefs,
  workerPosts,
} from "./dev-server.fixture.js";
import { contrastRatio, lstar, paintedRgb, readRootToken } from "./contrast.js";
import {
  axisLabels,
  chartHosts,
  chartPaintAt,
  drawnCandles,
  expectSankeyLabelsIntact,
  openOrdersDashboardCharts,
  openQuarterlyReviewCharts,
  openWeeklyReviewCharts,
  optionAt,
  paintedTexts,
  pointLabelTexts,
  readyCharts,
  seriesNames,
  seriesRects,
  showTipAt,
  WEEKLY_REVIEW_CHART_COUNT,
} from "./echart-hosts.js";

test.beforeEach(async ({ page }) => {
  // Charts are registry reads — every worker post after first render would
  // mean a re-query leaked in.
  await instrumentWorkerPosts(page);
});

test("weekly-review renders every chart bound to their fences", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const hosts = chartHosts(page);
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);

  // The aria description is generated from the tag's column bindings.
  await expect(hosts.nth(0)).toHaveAttribute("role", "img");
  await expect(hosts.nth(0)).toHaveAttribute(
    "aria-label",
    "bar chart of revenue by region",
  );
  await expect(hosts.nth(1)).toHaveAttribute(
    "aria-label",
    "scatter chart of revenue by orders, split by region",
  );
  await expect(hosts.nth(2)).toHaveAttribute(
    "aria-label",
    "histogram chart of amount",
  );
  await expect(hosts.nth(3)).toHaveAttribute(
    "aria-label",
    "line chart of orders by week, split by region",
  );
  await expect(hosts.nth(4)).toHaveAttribute(
    "aria-label",
    "area chart of orders by week, split by region",
  );
  await expect(hosts.nth(5)).toHaveAttribute(
    "aria-label",
    "heatmap chart of orders by week and region",
  );

  // The canvas renderer paints real pixels at the default 300px height —
  // the heatmap splits across zrender layers, so probe the first canvas.
  for (const host of await hosts.all()) {
    const box = await host.locator("canvas").first().boundingBox();
    expect(box?.width).toBeGreaterThan(0);
    expect(box?.height).toBeGreaterThan(0);
  }

  // Bar: the orders fence's three regions in authored revenue-desc order,
  // per-point labels on.
  const bar = await optionAt(page, 0);
  expect(bar.xAxis[0]?.data).toEqual(["West", "North", "South"]);
  expect(bar.series[0]?.type).toBe("bar");
  expect(bar.series[0]?.label?.show).toBe(true);
  expect(bar.series[0]?.data).toHaveLength(3);

  // Line: weekly_trend's series="region" pivot — one named series per
  // region in first-appearance order, legend on past one series.
  const line = await optionAt(page, 3);
  expect(line.series.map((s) => s.name)).toEqual(["North", "South", "West"]);
  expect(line.series.every((s) => s.type === "line")).toBe(true);
  expect(line.legend.length).toBeGreaterThan(0);

  // Area: the same fence normalized — stacked series on a pinned 0–1 axis.
  const area = await optionAt(page, 4);
  expect(area.series.every((s) => s.stack === "total")).toBe(true);
  expect(area.series.every((s) => s.areaStyle !== undefined)).toBe(true);
  expect(area.yAxis[0]?.max).toBe(1);

  // Grouped bar: region_weekday's series="weekday" pivot — seven series,
  // Monday first, so every one of the palette's first seven colours paints.
  await expect(hosts.nth(6)).toHaveAttribute(
    "aria-label",
    "bar chart of orders by region, split by weekday",
  );
  const weekdays = await optionAt(page, 6);
  expect(weekdays.series.map((s) => s.name)).toEqual([
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ]);
  expect(weekdays.xAxis[0]?.data).toEqual(["North", "South", "West"]);

  expect(errors).toEqual([]);
});

test("the Regional split's bar labels replace its value axis", async ({
  page,
  biacDevMutable,
}) => {
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  const { yAxis } = await optionAt(page, 0);
  const labels = await pointLabelTexts(page, 0);

  // Every bar carries its value, so the y ticks and gridlines only repeat
  // them; with no tick to correct the rounding each label keeps a decimal.
  expect(yAxis[0]?.axisLabel?.show).toBe(false);
  expect(yAxis[0]?.splitLine?.show).toBe(false);
  expect(labels).toEqual(["6.1k", "4.8k", "3.7k"]);
});

test("whole-number axes tick on whole numbers", async ({
  page,
  biacDevMutable,
}) => {
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // Order counts and week numbers are whole: no `5.0`, no half-week tick.
  const wholeAxes = [
    await axisLabels(page, 1, "xAxis"),
    await axisLabels(page, 3, "xAxis"),
    await axisLabels(page, 3, "yAxis"),
    await axisLabels(page, 4, "xAxis"),
  ];
  for (const ticks of wholeAxes) {
    expect(ticks.length).toBeGreaterThan(2);
    for (const tick of ticks) expect(tick).toMatch(/^[\d,]+$/);
  }

  // The 100% stack's axis is fractions of one and keeps its percent ticks.
  const shares = await axisLabels(page, 4, "yAxis");
  expect(shares.at(-1)).toBe("100%");
  expect(shares).toContain("20%");
});

test("the scatter, histogram and heatmap apply their own option shapes", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // Scatter: sparse [x,y] tuples on a value x-axis — one point per
  // region-week, one series per region, uniform 9px points (no `size`).
  const scatter = await optionAt(page, 1);
  expect(scatter.series.map((s) => s.name)).toEqual(["North", "South", "West"]);
  expect(scatter.series.every((s) => s.type === "scatter")).toBe(true);
  expect(scatter.xAxis[0]?.type).toBe("value");
  for (const s of scatter.series) {
    expect(s.data).toHaveLength(13);
    expect(s.symbolSize).toBe(9);
  }

  // Histogram: 355 amounts binned client-side at the rice-rule default —
  // ceil(2·∛355) = 15 bins on a value axis, one stacked gapless bar series
  // labelled Frequency on the y axis.
  const histogram = await optionAt(page, 2);
  expect(histogram.xAxis[0]?.type).toBe("value");
  expect(histogram.series[0]?.data).toHaveLength(15);
  expect(histogram.series[0]?.type).toBe("bar");
  expect(histogram.series[0]?.stack).toBe("total");
  expect(histogram.series[0]?.barCategoryGap).toBe(0);
  expect(histogram.yAxis[0]?.name).toBe("Frequency");

  // Heatmap: the weekly_trend fence pivoted to 39 [xi,yi,v] cells on dual
  // category axes — 13 week columns x North/South/West rows — with a
  // continuous visualMap spanning the observed 4..22 order counts.
  const heatmap = await optionAt(page, 5);
  expect(heatmap.series[0]?.type).toBe("heatmap");
  expect(heatmap.series[0]?.data).toHaveLength(39);
  expect(heatmap.xAxis[0]?.data).toHaveLength(13);
  expect(heatmap.yAxis[0]?.data).toEqual(["North", "South", "West"]);
  expect(heatmap.visualMap?.[0]?.min).toBe(4);
  expect(heatmap.visualMap?.[0]?.max).toBe(22);

  expect(errors).toEqual([]);
});

test("hovering the line chart shows an axis tooltip listing all regions", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDevMutable.url);
  const posts = await workerPosts(page);

  // The tooltip is an html div appended inside the chart host; an axis
  // trigger at mid-chart lists every series at the hovered week.
  const line = chartHosts(page).nth(3);
  await line.hover();
  const tip = line.locator("div", { hasText: "North:" });
  await expect(tip).toHaveCount(1);
  await expect(tip).toContainText("South:");
  await expect(tip).toContainText("West:");

  await expectNoNewWorkerPosts(page, posts);
  expect(errors).toEqual([]);
});

test("the scatter, histogram and heatmap tooltips name their bound columns", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDevMutable.url);
  const posts = await workerPosts(page);

  // Scatter item tooltip: the series marker/name, then one row per bound
  // column — x (orders), y (revenue).
  const scatter = chartHosts(page).nth(1);
  await showTipAt(page, 1);
  const scatterTip = scatter.locator("div", { hasText: "orders:" });
  await expect(scatterTip).toHaveCount(1);
  await expect(scatterTip).toContainText("revenue:");

  // Histogram axis tooltip: the hovered bin's range title, then the
  // Frequency series' count row.
  const histogram = chartHosts(page).nth(2);
  await histogram.hover();
  const histogramTip = histogram.locator("div", { hasText: "Frequency:" });
  await expect(histogramTip).toHaveCount(1);
  await expect(histogramTip).toContainText("–");

  // Heatmap item tooltip: one row per bound column — x (week), y (region),
  // value (orders); the first cell is week 1's 14 North orders.
  const heatmap = chartHosts(page).nth(5);
  await showTipAt(page, 5);
  const heatmapTip = heatmap.locator("div", { hasText: "week:" });
  await expect(heatmapTip).toHaveCount(1);
  await expect(heatmapTip).toContainText("region:");
  await expect(heatmapTip).toContainText("orders:");

  await expectNoNewWorkerPosts(page, posts);
  expect(errors).toEqual([]);
});

test("regional-orders draws the quarter as one calendar of 91 days", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}regional-orders`);

  const hosts = chartHosts(page);
  await expect(readyCharts(page)).toHaveCount(3);
  // The daily fence casts the date to varchar — a calendar cell still lands
  // on the day the query returned.
  await expect(hosts.nth(2)).toHaveAttribute(
    "aria-label",
    "calendar heatmap of orders by order_date",
  );

  const option = await optionAt(page, 2);
  expect(option.calendar?.[0]?.range).toBe("2026");
  expect(option.calendar).toHaveLength(1);
  expect(option.series).toHaveLength(1);
  expect(option.series[0]?.type).toBe("heatmap");
  expect(option.series[0]?.coordinateSystem).toBe("calendar");
  // 91 trading days across one quarter: 2026-07-06 … 2026-10-04.
  expect(option.series[0]?.data).toHaveLength(91);
  expect(option.series[0]?.data?.[0]).toEqual(["2026-07-06", 5]);
  expect(option.series[0]?.data?.at(-1)).toEqual(["2026-10-04", 4]);
  expect(option.visualMap?.[0]?.min).toBe(2);
  expect(option.visualMap?.[0]?.max).toBe(6);
  // A count of orders reads as a count, the same default the table beside
  // it gives: no decimals on the strip's ends.
  expect(option.visualMap?.[0]?.text).toEqual(["6", "2"]);

  // The item tooltip names the ISO day and the measure, whole.
  await showTipAt(page, 2, 0);
  const tip = hosts.nth(2).locator("div", { hasText: "2026-07-06" });
  await expect(tip).toHaveCount(1);
  await expect(tip).toContainText("orders: 5");
  await expect(tip).not.toContainText("5.00");

  expect(errors).toEqual([]);
});

test("the calendar's dark ramp keeps a data cell off the surface", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}regional-orders`);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator('[data-echarts-theme="dark"]')).toHaveCount(3);

  const option = await optionAt(page, 2);
  const [low, high] = option.visualMap?.[0]?.inRange?.color ?? [];
  expect(low).toBeDefined();
  // WCAG 2.2 SC 1.4.11: a day carrying data must not sink into the card an
  // empty one shows, and the ramp still brightens with the measure.
  const card = await readRootToken(page, "--card");
  expect(await contrastRatio(page, low!, card)).toBeGreaterThanOrEqual(3);
  // …and the ramp grades instead of collapsing: at least 40 L* points.
  expect(
    (await lstar(page, high!)) - (await lstar(page, low!)),
  ).toBeGreaterThanOrEqual(40);

  expect(errors).toEqual([]);
});

/** Click the chrome toggle and wait for every host to re-theme. */
async function toggleTheme(page: Page, target: "dark" | "light") {
  await page.getByRole("button", { name: `Switch to ${target} mode` }).click();
  await expect(page.locator(`[data-echarts-theme="${target}"]`)).toHaveCount(
    WEEKLY_REVIEW_CHART_COUNT,
  );
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
}

test("a tooltip shown at 1280 px never widens the page at 375 px", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // The engine hides its tooltip with visibility/opacity only, so the box
  // it leaves behind must not count toward the document's scroll width —
  // moving off the chart first proves a hidden tip is contained too.
  const bars = chartHosts(page).nth(0);
  await bars.hover();
  await expect(bars.locator("> div", { hasText: "revenue" })).toHaveCount(1);
  await page.mouse.move(5, 5);
  await page.setViewportSize({ width: 375, height: 812 });

  await expect
    .poll(() =>
      page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth - root.clientWidth;
      }),
    )
    .toBe(0);
  expect(errors).toEqual([]);
});

test("the area chart's tooltip is drawn whole inside its chart at 375 px", async ({
  page,
  biacDevMutable,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // Mid-chart is where the engine's own edge flip pushes an unconfined tip
  // past the chart's left edge on a phone-width host.
  const area = chartHosts(page).nth(4);
  await area.hover();
  const tip = area.locator("> div", { hasText: /\S/ });
  await expect(tip).toBeVisible();

  const hostBox = await area.boundingBox();
  const tipBox = await tip.boundingBox();
  if (!hostBox || !tipBox)
    throw new Error("the area chart host and its tooltip must both have a box");
  expect(tipBox.x).toBeGreaterThanOrEqual(hostBox.x);
  expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(
    hostBox.x + hostBox.width,
  );
});

test("the radial charts' name texts stay inside their hosts at phone width", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await openOrdersDashboardCharts(page, biacDev.url);

  // The host clips its overflow, so a name laid out past an edge is cut —
  // a stage a reader can no longer recognise. Read where the engine paints
  // each text, not the option that asked for it: host 6 is the radar, host
  // 7 the polar ring.
  for (const hostIndex of [6, 7]) {
    const painted = await paintedTexts(page, hostIndex);

    const names = painted.texts.filter((box) => /[a-z]/i.test(box.text ?? ""));
    expect(names.length).toBeGreaterThanOrEqual(4);
    for (const box of painted.texts) {
      const where = `"${box.text}" on host ${hostIndex}`;
      expect(box.x, `${where} starts at ${box.x}`).toBeGreaterThanOrEqual(0);
      expect(
        box.x + box.width,
        `${where} ends at ${box.x}`,
      ).toBeLessThanOrEqual(painted.width);
    }
  }
  expect(errors).toEqual([]);
});

test("the candle's date axis names its month and the bridge names every bar at phone width", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await openQuarterlyReviewCharts(page, biacDev.url);

  // The candle's ticks: the first names the month and the rest stay bare
  // days, and at least three survive the fit at phone width — "5 9 15 23"
  // gave a reader no month at all.
  const ticks = await axisLabels(page, 0, "xAxis", { painted: true });
  expect(ticks.length).toBeGreaterThanOrEqual(3);
  expect(ticks[0]).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
  expect(ticks.slice(1).every((text) => /^\d{1,2}$/.test(text))).toBe(true);

  // The bridge: every stage named inside the host, no two names overlapping
  // — the engine's own thinning left four of six bars nameless here.
  const bridge = await paintedTexts(page, 1);
  const stageNames = [
    "Q1 revenue",
    "New customers",
    "Expansion",
    "Contraction",
    "Churn",
    "Q2 revenue",
  ];
  const named = bridge.texts
    .filter((box) => stageNames.includes(box.text))
    .sort((a, b) => a.x - b.x);
  expect(named.map((box) => box.text)).toEqual(stageNames);
  for (const [index, box] of named.entries()) {
    expect(box.x, `"${box.text}" starts at ${box.x}`).toBeGreaterThanOrEqual(0);
    expect(
      box.x + box.width,
      `"${box.text}" ends at ${box.x}`,
    ).toBeLessThanOrEqual(bridge.width);
    const next = named[index + 1];
    if (next !== undefined) {
      expect(
        next.x,
        `"${next.text}" starts at ${next.x}, after "${box.text}" ends at ${box.x + box.width}`,
      ).toBeGreaterThanOrEqual(box.x + box.width);
    }
  }
  expect(errors).toEqual([]);
});

/** Every painted text's box on chart host `hostIndex`, in host pixels. */

test("the theme toggle repaints every chart in the other palette", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // Mark the live instances: a mode flip re-inits the engine, so a probe
  // property set now must not survive on the post-toggle instances.
  await page.evaluate(() => {
    document
      .querySelectorAll<HTMLElement>("[data-echarts-theme]")
      .forEach((el) => {
        const chart = (el as unknown as { echartsInstance?: unknown })
          .echartsInstance;
        if (chart) (chart as Record<string, unknown>).__probe = "light";
      });
  });
  const posts = await workerPosts(page);
  const lightRamp = (await optionAt(page, 5)).visualMap?.[0]?.inRange
    ?.color?.[0];
  // The Regional split's bar labels take each mode's muted text color from
  // the chart theme — `--muted-foreground` on white and on near-black.
  expect((await optionAt(page, 0)).series[0]?.label?.color).toBe("#57534e");

  await toggleTheme(page, "dark");
  const probes = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-echarts-theme]")].map(
      (el) =>
        (
          (el as unknown as { echartsInstance?: unknown }).echartsInstance as
            Record<string, unknown> | undefined
        )?.__probe,
    ),
  );
  expect(probes).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);

  // The heatmap's ramp is baked into the option — re-anchored to the dark
  // surface, not carried over from the light instance.
  const darkRamp = (await optionAt(page, 5)).visualMap?.[0]?.inRange
    ?.color?.[0];
  expect(darkRamp).not.toBe(lightRamp);
  expect((await optionAt(page, 0)).series[0]?.label?.color).toBe("#a8a29e");

  await toggleTheme(page, "light");

  // A repaint is client-side theme work — no re-query reaches the worker.
  await expectNoNewWorkerPosts(page, posts);
  expect(errors).toEqual([]);
});

/** The colours every chart should paint, read off the root's theme tokens. */
async function tokenPaint(page: Page) {
  const token = (name: string) => readRootToken(page, name);
  return {
    axisLabel: await token("--muted-foreground"),
    axisLine: await token("--chart-axis"),
    splitLine: await token("--border"),
    tooltipBackground: await token("--popover"),
    tooltipBorder: await token("--popover-border"),
    firstSeries: await token("--chart-1"),
  };
}

/** Asserts the Regional split's bars paint from the root's current tokens. */
async function expectChartPaintsTokens(page: Page): Promise<void> {
  expect(await chartPaintAt(page, 0)).toEqual(await tokenPaint(page));
}

test("every chart colour follows the theme tokens through a light, dark, light round trip", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDevMutable.url);
  await expectChartPaintsTokens(page);

  await toggleTheme(page, "dark");
  await expectChartPaintsTokens(page);
  expect((await chartPaintAt(page, 0)).splitLine).toBe("#292524");

  // Back to light: the charts re-init before `<html>` drops `.dark`, so
  // only a token read that names its own mode lands on the light values.
  await toggleTheme(page, "light");
  await expectChartPaintsTokens(page);
  expect((await chartPaintAt(page, 0)).splitLine).toBe("#e7e5e4");
  expect(errors).toEqual([]);
});

test("an edited token reaches the charts on the next theme flip", async ({
  page,
  biacDevMutable,
}) => {
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // Edit the light token rule itself, as DevTools' Styles pane does.
  await page.evaluate(() => {
    const rule = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .find(
        (r): r is CSSStyleRule =>
          r instanceof CSSStyleRule &&
          r.selectorText === ":root, .light, html[data-print-paper]",
      );
    if (!rule) throw new Error("no `:root, .light` token rule in the page");
    rule.style.setProperty("--border", "#ff00ff");
  });
  await toggleTheme(page, "dark");
  await toggleTheme(page, "light");

  expect((await chartPaintAt(page, 0)).splitLine).toBe("#ff00ff");
});

test("?region=Atlantis is pruned by the Region dropdown so every chart stays live", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review?region=Atlantis`);

  // Atlantis is not a region option: the dropdown validates the URL value
  // against its loaded options, drops the stale param, and every chart
  // render their unfiltered read — no empty faces.
  await expect(page).toHaveURL(/weekly-review\/$/);
  await expect(page.locator("[data-chart-empty]")).toHaveCount(0);
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
  expect(errors).toEqual([]);
});

/**
 * Stand in for a loaded host: while `window.__slowHeatmapFill` is set, every
 * `fill()` on a canvas inside the heatmap busy-waits 16 ms — one tick past
 * zrender's 15 ms incremental-layer budget. Wire before the first `goto`.
 */
async function slowHeatmapFill(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const fill = CanvasRenderingContext2D.prototype.fill;
    CanvasRenderingContext2D.prototype.fill = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      const slow = (window as { __slowHeatmapFill?: boolean })
        .__slowHeatmapFill;
      if (slow && this.canvas.closest('[aria-label^="heatmap chart"]')) {
        const until = performance.now() + 16;
        while (performance.now() < until);
      }
      Reflect.apply(fill, this, args);
    };
  });
}

test("a theme flip mid-paint disposes the heatmap without its paint frame reading it", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await slowHeatmapFill(page);
  await openWeeklyReviewCharts(page, biacDevMutable.url);

  // echarts marks every heatmap rect incremental, so zrender paints the
  // heatmap under a 15 ms budget and queues the rest for the next frame.
  // With each rect over budget, the 39 cells paint one per frame — the
  // next flip re-inits, so disposes, the heatmap while that frame is queued.
  await page.evaluate(() => {
    (window as { __slowHeatmapFill?: boolean }).__slowHeatmapFill = true;
  });
  for (const target of ["dark", "light", "dark", "light"] as const) {
    await toggleTheme(page, target);
  }
  await page.evaluate(() => {
    (window as { __slowHeatmapFill?: boolean }).__slowHeatmapFill = false;
  });
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
  expect(errors).toEqual([]);
});

test("?region=West narrows the filter-declaring charts while the trend charts stay whole", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review?region=West`);
  // The repeat's values query reads the same page filter, so only West's
  // iteration stays — two of its three charts go with the other regions.
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT - 2);

  // Bar: the wrapped `orders` read — one region, one bar.
  const bar = await optionAt(page, 0);
  expect(bar.xAxis[0]?.data).toEqual(["West"]);
  expect(bar.series[0]?.data).toHaveLength(1);

  // Scatter: the wrapped `region_week` read — the 13 West weeks.
  const scatter = await optionAt(page, 1);
  expect(scatter.series.map((s) => s.name)).toEqual(["West"]);
  expect(scatter.series[0]?.data).toHaveLength(13);

  // Line: weekly_trend carries no filter — all three regions stay.
  const line = await optionAt(page, 3);
  expect(line.series.map((s) => s.name)).toEqual(["North", "South", "West"]);

  expect(errors).toEqual([]);
});

test("the index page renders a <BarChart> beside its <Table>", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(biacDevMutable.url);

  const host = chartHosts(page);
  await expect(readyCharts(page)).toHaveCount(1);
  await expect(host).toHaveAttribute(
    "aria-label",
    "bar chart of revenue by region",
  );
  const box = await host.locator("canvas").boundingBox();
  expect(box?.width).toBeGreaterThan(0);
  expect(box?.height).toBe(300);

  const option = await optionAt(page, 0);
  expect(option.xAxis[0]?.data).toEqual(["West", "North", "South"]);
  expect(option.series[0]?.data).toHaveLength(3);
  expect(errors).toEqual([]);
});

test("the orders dashboard draws the channel donut, the checkout funnel, the session treemap, the channel flow, the checkout radar, the checkout ring and the sessions bar from their fences", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openOrdersDashboardCharts(page, biacDev.url);

  const hosts = chartHosts(page);
  // The two cartesian charts the page shipped with come first; the seven
  // channel charts follow in page order.
  await expect(hosts.nth(2)).toHaveAttribute(
    "aria-label",
    "donut chart of orders by channel",
  );
  await expect(hosts.nth(3)).toHaveAttribute(
    "aria-label",
    "funnel chart of sessions by stage",
  );
  await expect(hosts.nth(4)).toHaveAttribute(
    "aria-label",
    "treemap chart of sessions by stage, grouped by channel",
  );
  await expect(hosts.nth(5)).toHaveAttribute(
    "aria-label",
    "sankey chart of sessions from channel to stage",
  );
  await expect(hosts.nth(6)).toHaveAttribute(
    "aria-label",
    "radar chart of sessions by stage, split by channel",
  );
  await expect(hosts.nth(7)).toHaveAttribute(
    "aria-label",
    "polar chart of sessions by stage, split by channel",
  );
  await expect(hosts.nth(8)).toHaveAttribute(
    "aria-label",
    "bar chart of sessions by channel",
  );

  // The donut reads `channels` in orders-desc order with the page's 55px
  // hole, and its legend carries the slice names so they can be toggled.
  const donut = await optionAt(page, 2);
  expect(donut.series[0]?.type).toBe("pie");
  expect(donut.series[0]?.radius).toEqual([55, "70%"]);
  expect(seriesNames(donut.series[0])).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect(donut.legend).toHaveLength(1);

  // The funnel keeps the fence's stage order — no re-sort — and labels
  // each stage with its measure: the names sit in its legend.
  const funnel = await optionAt(page, 3);
  expect(funnel.series[0]?.type).toBe("funnel");
  expect(funnel.series[0]?.sort).toBe("none");
  expect(seriesNames(funnel.series[0])).toEqual([
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
  ]);

  // The treemap bands the fence's stages under their channel, each band
  // named above its rectangles, and never zooms: a report page scrolls.
  const treemap = await optionAt(page, 4);
  expect(treemap.series[0]?.type).toBe("treemap");
  expect(treemap.series[0]?.roam).toBe(false);
  expect(treemap.series[0]?.upperLabel?.show).toBe(true);
  const bands = (treemap.series[0]?.data ?? []) as {
    name?: unknown;
    children?: { name?: unknown }[];
  }[];
  expect(bands.map((band) => band.name)).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect(bands.map((band) => band.children?.length)).toEqual([4, 4, 4]);
  expect(bands[0]?.children?.map((stage) => stage.name)).toEqual([
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
  ]);

  // The channel flow keeps the fence's row order — no layout optimisation
  // re-sorts the nodes — and draws one link per row: three channels, four
  // stages, twelve edges.
  const sankey = await optionAt(page, 5);
  expect(sankey.series[0]?.type).toBe("sankey");
  expect(sankey.series[0]?.layoutIterations).toBe(0);
  expect(sankey.series[0]?.lineStyle?.color).toBe("source");
  expect(sankey.series[0]?.edgeLabel?.show).toBe(true);
  expect(seriesNames(sankey.series[0])).toEqual([
    "Direct",
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
    "Marketplace",
    "Partner",
  ]);
  expect(sankey.series[0]?.links).toHaveLength(12);

  // The radar reads that same fence as one polygon per channel over four
  // indicators, every axis sharing one maximum so a shape's reach means the
  // same thing on each stage. The largest cell — 4,200 sessions — is
  // already a round maximum, so the grid draws it unrounded.
  const radar = await optionAt(page, 6);
  expect(radar.series[0]?.type).toBe("radar");
  expect(seriesNames(radar.series[0])).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  const polygons = (radar.series[0]?.data ?? []) as { value?: number[] }[];
  expect(polygons.map((polygon) => polygon.value)).toEqual([
    [4200, 2100, 900, 420],
    [3600, 1500, 520, 190],
    [1500, 700, 280, 120],
  ]);
  const indicators = radar.radar?.[0]?.indicator ?? [];
  expect(indicators.map((indicator) => indicator.name)).toEqual([
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
  ]);
  expect(indicators.map((indicator) => indicator.max)).toEqual([
    4200, 4200, 4200, 4200,
  ]);

  // The polar turns the same stages into angles and draws one bar series
  // per channel on the ring, all three stacked into each angle's segment.
  const polar = await optionAt(page, 7);
  expect(polar.angleAxis?.[0]?.data).toEqual([
    "Visited site",
    "Viewed a product",
    "Added to cart",
    "Purchased",
  ]);
  expect(polar.series.map((entry) => entry.name)).toEqual([
    "Direct",
    "Marketplace",
    "Partner",
  ]);
  expect(polar.series.map((entry) => entry.type)).toEqual([
    "bar",
    "bar",
    "bar",
  ]);
  expect(polar.series.map((entry) => entry.coordinateSystem)).toEqual([
    "polar",
    "polar",
    "polar",
  ]);
  expect(new Set(polar.series.map((entry) => entry.stack)).size).toBe(1);
  expect(polar.series.map((entry) => entry.data)).toEqual([
    [4200, 2100, 900, 420],
    [3600, 1500, 520, 190],
    [1500, 700, 280, 120],
  ]);

  // The sessions bar sums each channel's stages, largest first.
  const sessions = await optionAt(page, 8);
  expect(sessions.series[0]?.type).toBe("bar");
  expect(sessions.xAxis[0]?.data).toEqual(["Direct", "Marketplace", "Partner"]);

  // Every node keeps its name and no two edge labels stack, at the desktop
  // width and at the phone width the card layout narrows the chart to.
  await expectSankeyLabelsIntact(page, 5);
  await page.setViewportSize({ width: 375, height: 812 });
  await expectSankeyLabelsIntact(page, 5);

  expect(errors).toEqual([]);
});

/** A candle's x as the ISO day it names, whatever echarts kept (Date or epoch ms). */
function isoDay(x: unknown): string {
  return new Date(x as string | number | Date).toISOString().slice(0, 10);
}

test("the quarterly review draws its candles over a volume band, its running-total bridge and its two-axis combo from their fences", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openQuarterlyReviewCharts(page, biacDev.url);
  const hosts = chartHosts(page);

  // The aria description names each chart's own bindings — four legs and the
  // volume column, the bridge's measure and stage, the combo's two measures
  // and the one on the second axis.
  await expect(hosts.nth(0)).toHaveAttribute("role", "img");
  await expect(hosts.nth(0)).toHaveAttribute(
    "aria-label",
    "candlestick chart of open, high, low, close by day, with volume from shares",
  );
  await expect(hosts.nth(1)).toHaveAttribute(
    "aria-label",
    "waterfall chart of amount by stage",
  );
  await expect(hosts.nth(2)).toHaveAttribute(
    "aria-label",
    "combo chart of revenue, margin by quarter, margin on the second axis",
  );

  // The candles: one per trading day on a time axis, the tuple in echarts'
  // `[x, open, close, low, high]` order. Reading the legs by name through
  // `drawnCandles` is what makes a swapped body fail here.
  const candles = await optionAt(page, 0);
  expect(candles.xAxis[0]?.type).toBe("time");
  const drawn = drawnCandles(candles.series[0]);
  expect(drawn).toHaveLength(15);
  const { x: firstDay, ...firstLegs } = drawn[0]!;
  expect(firstLegs).toEqual({
    open: 96.2,
    close: 98.8,
    low: 95.1,
    high: 99.4,
  });
  expect(isoDay(firstDay)).toBe("2026-01-05");
  const lastCandle = drawn[14]!;
  expect(isoDay(lastCandle.x)).toBe("2026-01-23");
  expect({
    open: lastCandle.open,
    close: lastCandle.close,
    low: lastCandle.low,
    high: lastCandle.high,
  }).toEqual({ open: 105.1, close: 103.9, low: 103.4, high: 106.4 });

  // Up candles paint the positive token and down candles the negative one —
  // the canvas cannot inherit CSS, so the option carries the resolved hexes.
  const up = await readRootToken(page, "--positive");
  const down = await readRootToken(page, "--negative");
  expect(candles.series[0]?.itemStyle?.color).toBe(up);
  expect(candles.series[0]?.itemStyle?.color0).toBe(down);
  expect(candles.series[0]?.itemStyle?.borderColor).toBe(up);
  expect(candles.series[0]?.itemStyle?.borderColor0).toBe(down);

  // The volume band: a bar series on the second value axis, which sits on
  // the right without gridlines and tops out at three times the busiest day
  // (5,890,000 shares) so the band fills the plot's bottom third. The price
  // axis is scaled, so the candles fill the grid instead of flattening at 0.
  const volume = candles.series[1];
  expect(volume?.type).toBe("bar");
  expect(volume?.yAxisIndex).toBe(1);
  expect(volume?.data).toHaveLength(15);
  expect(candles.yAxis[0]?.scale).toBe(true);
  expect(candles.yAxis[1]?.position).toBe("right");
  expect(candles.yAxis[1]?.splitLine?.show).toBe(false);
  expect(candles.yAxis[1]?.max).toBe(17_670_000);

  // The bridge: one custom series, because a change bar spans two running
  // totals and no native mark draws that. The datum is `[stage, start, end]`
  // in query order, and the four changes walk 1,200,000 to the 1,464,000 the
  // chart appends as its own closing total — a bar the query never returned.
  const waterfall = await optionAt(page, 1);
  const bridge = waterfall.series[0];
  expect(bridge?.type).toBe("custom");
  expect(bridge?.clip).toBe(false);
  expect(bridge?.data).toEqual([
    ["Q1 revenue", 0, 1_200_000],
    ["New customers", 1_200_000, 1_464_000],
    ["Expansion", 1_464_000, 1_596_000],
    ["Contraction", 1_596_000, 1_548_000],
    ["Churn", 1_548_000, 1_464_000],
    ["Q2 revenue", 0, 1_464_000],
  ]);

  // The rendered bars: the renderItem drew one rect per step, all one slot
  // wide, coloured by kind — the opening and closing totals in the palette's
  // first colour, the rises in the positive token and the falls in the
  // negative one. The taller closing total sits higher on the same scale.
  const rects = await seriesRects(page, 1);
  expect(rects).toHaveLength(6);
  const widths = new Set(rects.map((rect) => Math.round(rect.width)));
  expect(widths.size).toBe(1);
  expect([...widths][0]).toBeGreaterThan(0);
  const colours = {
    total: await paintedRgb(page, await readRootToken(page, "--chart-1")),
    increase: await paintedRgb(page, up),
    decrease: await paintedRgb(page, down),
  };
  expect(
    await Promise.all(rects.map((rect) => paintedRgb(page, rect.fill))),
  ).toEqual([
    colours.total,
    colours.increase,
    colours.increase,
    colours.decrease,
    colours.decrease,
    colours.total,
  ]);
  expect(rects[5]!.y).toBeLessThan(rects[0]!.y);
  expect(rects[5]!.height / rects[0]!.height).toBeCloseTo(1.464 / 1.2, 1);

  // The key row under the plot names the three kinds the bridge drew, in
  // Increase / Decrease / Total order — outside the canvas, so the page's
  // own text, search and tests can read it.
  await expect(
    page.getByRole("figure", { name: "Revenue bridge" }).getByRole("listitem"),
  ).toHaveText(["Increase", "Decrease", "Total"]);

  // The combo: the bar measure on the left axis and the line on the right
  // one, each axis ticking in its own unit — thousands of dollars on the
  // left, percent on the right — over one shared quarter band.
  const combo = await optionAt(page, 2);
  expect(combo.series.map((series) => series.name)).toEqual([
    "revenue",
    "margin",
  ]);
  expect(combo.series.map((series) => series.type)).toEqual(["bar", "line"]);
  expect(combo.series.map((series) => series.yAxisIndex)).toEqual([0, 1]);
  expect(combo.series[0]?.data).toHaveLength(4);
  expect(combo.xAxis[0]?.data).toEqual(["Q1", "Q2", "Q3", "Q4"]);
  expect(combo.yAxis).toHaveLength(2);
  expect(combo.yAxis[1]?.position).toBe("right");
  expect(combo.yAxis[1]?.splitLine?.show).toBe(false);
  expect(combo.legend).toHaveLength(1);
  const leftTicks = await axisLabels(page, 2, "yAxis");
  const rightTicks = await axisLabels(page, 2, "yAxis", { axisIndex: 1 });
  for (const tick of leftTicks) expect(tick).toContain("$");
  for (const tick of rightTicks) expect(tick).toMatch(/%$/);
  expect(rightTicks).not.toEqual(leftTicks);

  expect(errors).toEqual([]);
});

test("the quarterly review's tooltips name the candle's legs, the bridge's kind and the combo's measures", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openQuarterlyReviewCharts(page, biacDev.url);
  const hosts = chartHosts(page);

  // A candle's tooltip reads the projected record, never the tuple: the day
  // as its title, then the four legs and the day's traded shares.
  await showTipAt(page, 0, 0);
  const candleTip = hosts.nth(0).locator("div", { hasText: "Open:" });
  await expect(candleTip).toHaveCount(1);
  await expect(candleTip).toContainText("High:");
  await expect(candleTip).toContainText("Low:");
  await expect(candleTip).toContainText("Close:");
  await expect(candleTip).toContainText("Volume:");
  await expect(candleTip).toContainText("2026-01-05");

  // A change bar names its kind, its change with a sign, and the running
  // total it lands on, both through the page's `num0k` format.
  await showTipAt(page, 1, 1);
  const increaseTip = hosts.nth(1).locator("div", { hasText: "Increase:" });
  await expect(increaseTip).toHaveCount(1);
  await expect(increaseTip).toContainText("+264k");
  await expect(increaseTip).toContainText("Running total: 1,464k");

  // The closing bar the chart appended says so, because it came from the
  // running total rather than from the query.
  await showTipAt(page, 1, 5);
  const closingTip = hosts.nth(1).locator("div", {
    hasText: "Total (computed):",
  });
  await expect(closingTip).toHaveCount(1);
  await expect(closingTip).toContainText("1,464k");

  // The combo's axis tooltip lists the measures by name, so a two-axis
  // chart never leaves the reader guessing which line is which.
  await showTipAt(page, 2, 1);
  const comboTip = hosts.nth(2).locator("div", { hasText: "revenue:" });
  await expect(comboTip).toHaveCount(1);
  await expect(comboTip).toContainText("margin:");

  expect(errors).toEqual([]);
});

const BAD_CHART_REFS = [
  {
    name: "an undeclared data name",
    // The "Revenue by region" <BarChart> is the page's only reader of the
    // query file, so its reference anchors the mutation on that chart.
    from: 'data="/queries/region_orders" x="region"',
    to: 'data="ghost_query" x="region"',
    want: ["ghost_query", "no sql fence on this page declares this name"],
  },
  {
    name: "an unknown x column",
    from: 'x="region"',
    to: 'x="regeon"',
    want: ['column "regeon" is not in the result', "region, orders, revenue"],
  },
  {
    name: "an unknown y column",
    from: 'y="revenue"',
    to: 'y="revnue"',
    want: ['column "revnue" is not in the result', "region, orders, revenue"],
  },
  {
    name: "an unknown series column",
    from: 'series="region"',
    to: 'series="regeon"',
    want: [
      'column "regeon" is not in the result',
      "week, region, orders, revenue",
    ],
  },
  {
    name: "an unknown histogram value column",
    from: 'value="amount"',
    to: 'value="amoun"',
    want: ['column "amoun" is not in the result', "amount"],
  },
  {
    name: "an unknown heatmap value column",
    // Anchor on the Heatmap's own pair: the region pivot's `value="orders"`
    // sits earlier in the page and would take a bare `value=` mutation.
    from: 'y="region" value="orders"',
    to: 'y="region" value="ordrs"',
    want: ['column "ordrs" is not in the result', "week, region, orders"],
  },
] as const;

// `series="region"`'s first occurrence sits on the <ScatterChart>,
// `value=` on the <Histogram>/<Heatmap>; the other mutations hit the
// <BarChart>. Either way one widget alerts and every other chart stands.
testBadRefs(
  "weekly-review",
  "pages/weekly-review.md",
  BAD_CHART_REFS,
  async (page) => {
    await expect(
      page.getByRole("heading", { name: "Weekly review" }),
    ).toBeVisible();
    await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT - 1);
  },
);
