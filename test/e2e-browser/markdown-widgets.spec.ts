import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { expectMinTargetSize } from "./target-size.js";
import { kpiRow } from "./weekly-review.js";

interface Box {
  top: number;
  width: number;
}

/** Top and width of the KPI row's three children, read in one layout pass. */
async function childBoxes(row: Locator): Promise<[Box, Box, Box]> {
  const boxes = await row.locator("> *").evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      return { top: box.top, width: box.width };
    }),
  );
  if (boxes.length !== 3) {
    throw new Error(`expected 3 row children, found ${boxes.length}`);
  }
  return boxes as [Box, Box, Box];
}

/** The `mdx echo` snippet `pages/weekly-review.md` ends with. */
const SHARE_SNIPPET =
  '<BarChart data="region_share" x="region" y="pct_of_total" />';

/** The snippet with `x=`'s value dropped — `y` is where the parse fails. */
const BROKEN_SNIPPET = '<BarChart data="region_share" x= y="pct_of_total" />';

test("an mdx echo snippet draws its chart, then shows the markup that drew it", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const chart = page.getByRole("img", {
    name: "bar chart of pct_of_total by region",
  });
  const fence = page.locator("main pre.shiki", { hasText: SHARE_SNIPPET });
  await expect(chart).toHaveAttribute("data-echarts-ready");
  await expect(fence).toHaveCount(1);
  expect((await fence.innerText()).trim()).toBe(SHARE_SNIPPET);
  const chartBeforeFence = await chart.evaluate(
    (host, pre) =>
      Boolean(
        host.compareDocumentPosition(pre!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    await fence.elementHandle(),
  );
  expect(chartBeforeFence).toBe(true);
  expect(errors).toEqual([]);
});

test("an mdx echo snippet that fails to parse fails the page at its line in the page file", async ({
  page,
  biacDevMutable,
}) => {
  const pageFile = join(biacDevMutable.projectDir, "pages/weekly-review.md");
  const source = readFileSync(pageFile, "utf8");
  // The compiler reports the `y` after the dropped `x=`, so locate that
  // offset in the source rather than pinning a line another edit shifts.
  const brokenAt = source.indexOf(SHARE_SNIPPET) + BROKEN_SNIPPET.indexOf("y=");
  const before = source.slice(0, brokenAt);
  const line = before.split("\n").length;
  const column = brokenAt - before.lastIndexOf("\n");
  writeFileSync(pageFile, source.replace(SHARE_SNIPPET, BROKEN_SNIPPET));
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const alert = page.getByRole("alert");
  await expect(alert).toContainText("This page failed to compile");
  await expect(alert).toContainText(`pages/weekly-review.md:${line}:${column}`);
});

test("the page renders the three callout variants with their type tints", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  // Document order: Reading guide (info), Concentration risk (warning),
  // Clean lift (success) — each carries its palette as classes.
  const notes = page.getByRole("note");
  await expect(notes).toHaveCount(3);
  await expect(notes.nth(0)).toHaveClass(/bg-info-surface/);
  await expect(notes.nth(0)).toContainText("Reading guide");
  await expect(notes.nth(1)).toHaveClass(/bg-warning-surface/);
  await expect(notes.nth(1)).toContainText("Concentration risk");
  await expect(notes.nth(2)).toHaveClass(/bg-success-surface/);
  await expect(notes.nth(2)).toContainText("Clean lift");
  expect(errors).toEqual([]);
});

test("<Details> toggles aria-expanded and reveals its panel", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const trigger = page.getByRole("button", { name: "Metric definitions" });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("count of booked orders")).toBeVisible();

  // The `open` details starts expanded without a click.
  await expect(
    page.getByRole("button", { name: "How the region filter works" }),
  ).toHaveAttribute("aria-expanded", "true");
  expect(errors).toEqual([]);
});

test("the <Details> triggers are at least 24 px tall", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  // The three triggers stack with no spacing between them, so SC 2.5.8's
  // spacing exception cannot apply: each box has to reach 24 px itself.
  const names = [
    "Metric definitions",
    "How the region filter works",
    "Mobile summary",
  ];
  await expect(page.getByRole("button", { name: names[0] })).toBeVisible();
  for (const name of names)
    await expectMinTargetSize(page.getByRole("button", { name }), 24);
  expect(errors).toEqual([]);
});

test("<Details openMobile> resolves against the viewport only at mount", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const trigger = page.getByRole("button", { name: "Mobile summary" });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  // Resizing past the breakpoint after mount never flips the reader's
  // disclosure — only a fresh load below `md` starts the panel open.
  await page.setViewportSize({ width: 500, height: 720 });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(errors).toEqual([]);
});

test("the order-mix tablist switches panels by click and arrow keys", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const chartTab = page.getByRole("tab", { name: "Chart" });
  const tableTab = page.getByRole("tab", { name: "Table" });
  await expect(chartTab).toHaveAttribute("aria-selected", "true");

  await tableTab.click();
  await expect(tableTab).toHaveAttribute("aria-selected", "true");
  await expect(chartTab).toHaveAttribute("aria-selected", "false");
  const visiblePanel = page.locator('[role="tabpanel"]:not([hidden])');
  await expect(visiblePanel.locator("table tbody tr").first()).toBeVisible();

  // Panels stay mounted: the hidden Chart panel keeps its echarts host.
  await expect(
    page.locator('[role="tabpanel"][hidden] [data-echarts-theme]'),
  ).toHaveCount(1);

  // Roving focus with activateOnFocus: ArrowRight wraps Chart→Table,
  // ArrowLeft steps back.
  await page.keyboard.press("ArrowRight");
  await expect(chartTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(tableTab).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(chartTab).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});

test("the single accordion closes the open item; the multi accordion keeps both", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const methodology = page.getByRole("button", { name: "Methodology" });
  const quality = page.getByRole("button", { name: "Data quality" });
  await expect(methodology).toHaveAttribute("aria-expanded", "false");
  await expect(quality).toHaveAttribute("aria-expanded", "false");

  await quality.click();
  await expect(quality).toHaveAttribute("aria-expanded", "true");
  await methodology.click();
  await expect(methodology).toHaveAttribute("aria-expanded", "true");
  await expect(quality).toHaveAttribute("aria-expanded", "false");

  // No `single` on the second accordion — both items stay open.
  const changeLog = page.getByRole("button", { name: "Change log" });
  const sources = page.getByRole("button", { name: "Sources" });
  await changeLog.click();
  await sources.click();
  await expect(changeLog).toHaveAttribute("aria-expanded", "true");
  await expect(sources).toHaveAttribute("aria-expanded", "true");
  expect(errors).toEqual([]);
});

test("the KPI row shares thirds at 1280px and wraps to full-width lines at 500px", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${biacDevMutable.url}weekly-review`);

  const row = kpiRow(page);
  await expect(row.locator("> *")).toHaveCount(3);

  // Wide: one line, equal thirds.
  const wide = await childBoxes(row);
  expect(Math.abs(wide[1].top - wide[0].top)).toBeLessThan(2);
  expect(Math.abs(wide[2].top - wide[0].top)).toBeLessThan(2);
  expect(Math.abs(wide[0].width - wide[1].width)).toBeLessThan(2);
  expect(wide[0].width).toBeGreaterThan(200);

  // Narrow: each cell wraps onto its own full-width line.
  await page.setViewportSize({ width: 500, height: 720 });
  const narrow = await childBoxes(row);
  expect(narrow[1].top).toBeGreaterThan(narrow[0].top + 50);
  expect(narrow[2].top).toBeGreaterThan(narrow[1].top + 50);
  expect(narrow[0].width).toBeGreaterThan(narrow[1].width - 2);
  expect(narrow[0].width).toBeLessThan(480);

  // The slice's widgets never force the page wide: the Row's cells stack
  // inside its own box, and the tablist scrolls within its own wrapper.
  // (The page-level scrollWidth is owned by the shiki fences, which
  // overflow at phone width — pre-existing, tracked for the usability
  // audit.)
  const rowOverflow = await row.evaluate(
    (el) => el.scrollWidth - el.clientWidth,
  );
  expect(rowOverflow).toBeLessThanOrEqual(0);
  const tablistWrapper = page
    .locator("div.overflow-x-auto")
    .filter({ has: page.getByRole("tablist") });
  const tablistOverflow = await tablistWrapper.evaluate(
    (el) => el.scrollWidth - el.clientWidth,
  );
  expect(tablistOverflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
