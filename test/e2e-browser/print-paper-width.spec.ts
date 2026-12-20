import type { Page } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import {
  pdfPageCount,
  pdfText,
  rasterisePdfPage,
  type Sheet,
} from "../lib/pdf-page-raster.js";

/** Playwright prints at the stylesheet's Letter size, 100 dpi → 850 x 1100. */
const DPI = 100;

/** A pixel the sheet actually draws: anything darker than the card border. */
function isInk(colour: string): boolean {
  return Math.max(...channels(colour)) < 240;
}

/** A pixel that carries a series colour rather than ink, border or paper. */
function isSeries(colour: string): boolean {
  const [red, green, blue] = channels(colour);
  const max = Math.max(red, green, blue);
  return max - Math.min(red, green, blue) > 40 && max > 80;
}

function channels(colour: string): [number, number, number] {
  const value = Number.parseInt(colour.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The box of the first pixels `matches`, scanning rows `top`–`bottom`. */
function bounds(
  sheet: Sheet,
  matches: (colour: string) => boolean,
  top = 0,
  bottom = sheet.height,
): Bounds {
  let left = Infinity;
  let right = -Infinity;
  let first = Infinity;
  let last = -Infinity;
  for (let y = Math.max(0, top); y < Math.min(sheet.height, bottom); y += 1) {
    for (let x = 0; x < sheet.width; x += 1) {
      if (!matches(sheet.colourAt(x, y))) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      first = Math.min(first, y);
      last = Math.max(last, y);
    }
  }
  if (left === Infinity) throw new Error("no matching pixel on the sheet");
  return { left, right, top: first, bottom: last };
}

/** The length of the longest run of `matches` on row `y`. */
function longestRun(
  sheet: Sheet,
  y: number,
  matches: (colour: string) => boolean,
): number {
  let run = 0;
  let longest = 0;
  for (let x = 0; x < sheet.width; x += 1) {
    run = matches(sheet.colourAt(x, y)) ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/**
 * The box of the one filled disc a pie chart draws. A legend swatch is a
 * dozen pixels wide and a flat series line is one or two rows, so a run
 * wider than 100 px repeated down at least twenty rows is the disc itself —
 * no page fractions to drift when the page grows.
 */
function discBounds(sheet: Sheet): Bounds {
  let best: { top: number; bottom: number } | null = null;
  let start: number | null = null;
  for (let y = 0; y <= sheet.height; y += 1) {
    const wide = y < sheet.height && longestRun(sheet, y, isSeries) > 100;
    if (wide && start === null) start = y;
    if (wide || start === null) continue;
    const band = { top: start, bottom: y - 1 };
    if (
      band.bottom - band.top >= 20 &&
      (best === null || band.bottom - band.top > best.bottom - best.top)
    ) {
      best = band;
    }
    start = null;
  }
  if (best === null) throw new Error("no filled disc on the sheet");
  return bounds(sheet, isSeries, best.top, best.bottom + 1);
}

/** The sheet carrying `text`, so a taller page does not move the assertion. */
function pageWith(pdf: Buffer, text: string): number {
  const index = pdfText(pdf)
    .split("\f")
    .findIndex((page) => page.includes(text));
  if (index === -1) throw new Error(`no sheet carries "${text}"`);
  return index + 1;
}

/** The x-axis label row: the line listing the most tick values. */
function axisTicks(pageText: string): readonly number[] {
  const rows = pageText
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(
      (parts) => parts.length >= 3 && parts.every((part) => /^\d+$/.test(part)),
    )
    .map((parts) => parts.map(Number));
  if (rows.length === 0)
    throw new Error(`no numeric axis row in:\n${pageText}`);
  return rows.reduce((best, row) => (row.length > best.length ? row : best));
}

/** Waits for every chart on the page to have finished drawing. */
async function waitForCharts(page: Page): Promise<void> {
  await expect(page.locator("main [role=status]")).toHaveCount(0);
  await page.waitForFunction(
    () =>
      document.querySelectorAll("[data-echarts-theme]").length > 0 &&
      document.querySelectorAll("[data-echarts-ready]").length ===
        document.querySelectorAll("[data-echarts-theme]").length,
    null,
    { timeout: 60_000 },
  );
}

/** The card the sheet draws: its border is the outermost ink on a centred page. */
function cardEdges(sheet: Sheet): { left: number; right: number } {
  const left = bounds(sheet, isInk).left;
  return { left, right: sheet.width - 1 - left };
}

/**
 * Nothing a chart draws may run past its card. A canvas laid out at the
 * screen's width is clipped at the card's padding edge, so this alone does
 * not prove the domain is complete — the axis ticks and the donut's centre
 * do — but a drawing that overflows an unclipped card is caught here.
 */
function expectSeriesInsideCard(sheet: Sheet): void {
  const card = cardEdges(sheet);
  const series = bounds(sheet, isSeries);
  expect(
    series.right,
    `series reach ${series.right}, card ends ${card.right}`,
  ).toBeLessThan(card.right - 8);
}

test("the paper sheet draws each dashboard chart at its card, full domain", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/orders-dashboard/`);
  await waitForCharts(page);

  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdfPageCount(pdf)).toBeGreaterThan(1);

  // "Orders by week" plots weekly values that reach the thirteenth week; a
  // canvas drawn at the screen's width is clipped at its card, so its axis
  // stops around week nine and the last two ticks never reach the sheet.
  const lineSheet = pageWith(pdf, "Orders by week");
  const ticks = axisTicks(pdfText(pdf).split("\f")[lineSheet - 1]!);
  expect(Math.max(...ticks), `ticks ${ticks.join(" ")}`).toBeGreaterThanOrEqual(
    13,
  );

  // The donut's centre is its card's centre: a canvas laid out at the
  // screen's width prints the circle half a card to the right.
  const donutSheet = pageWith(pdf, "Order mix by channel");
  const donut = rasterisePdfPage(pdf, donutSheet, DPI);
  const card = cardEdges(donut);
  const disc = discBounds(donut);
  const centre = (disc.left + disc.right) / 2;
  const cardCentre = (card.left + card.right) / 2;
  expect(
    Math.abs(centre - cardCentre),
    `donut drawn ${disc.left}-${disc.right}, card ${card.left}-${card.right}`,
  ).toBeLessThanOrEqual((card.right - card.left) * 0.02);

  expectSeriesInsideCard(donut);

  expect(errors).toEqual([]);
});

test("a dark reader's sheet has a white canvas, not a dark margin", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/orders-dashboard/`);
  await waitForCharts(page);
  await page.locator('button[aria-label="Switch to dark mode"]').click();
  await expect(page.locator("html.dark")).toHaveCount(1);

  const pdf = await page.pdf({ preferCSSPageSize: true });
  const sheet = rasterisePdfPage(pdf, 1, DPI);

  // The browser paints its own canvas with the root's `color-scheme`; a dark
  // scheme prints a near-black margin around the sheet whatever the tokens
  // say, so the corner is the colour that proves the paper state.
  expect(sheet.colourAt(2, 2)).toBe("#ffffff");
  expect(sheet.colourAt(sheet.width - 3, sheet.height - 3)).toBe("#ffffff");
  expect(errors).toEqual([]);
});

test("the paper sheet draws both report tabs at their card, week 13 included", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/printable-report/`);
  await waitForCharts(page);

  const pdf = await page.pdf({ preferCSSPageSize: true });
  const sheet = pageWith(pdf, "The quarter, two ways");
  const raster = rasterisePdfPage(pdf, sheet, DPI);

  // The bar chart's x axis names all thirteen week buckets; clipped at the
  // screen's width it stops around week eight.
  const ticks = axisTicks(pdfText(pdf).split("\f")[sheet - 1]!);
  expect(ticks.length, `ticks ${ticks.join(" ")}`).toBeGreaterThanOrEqual(12);
  expect(ticks).toContain(13);

  expectSeriesInsideCard(raster);
  expect(errors).toEqual([]);
});
