import type { Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  test,
  resultTables,
} from "./dev-server.fixture.js";
import { openWeeklyReview } from "./weekly-review.js";

/** One computed property of the first element a selector matches. */
function computed(
  page: Page,
  selector: string,
  property: string,
): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate(
      (element, name) => getComputedStyle(element).getPropertyValue(name),
      property,
    );
}

/** The channel triple of a CSS colour written `#rrggbb` or `rgb(r, g, b)`. */
function channels(colour: string): [number, number, number] {
  const hex = colour.trim().match(/^#([0-9a-f]{6})$/i);
  if (hex !== null) {
    const value = Number.parseInt(hex[1]!, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }
  const [r = 0, g = 0, b = 0] = (colour.match(/\d+/g) ?? []).map(Number);
  return [r, g, b];
}

/** WCAG contrast of a CSS colour against white paper. */
function contrastOnWhite(colour: string): number {
  const [r, g, b] = channels(colour);
  const linear = (value: number): number => {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return 1.05 / (luminance + 0.05);
}

/**
 * The result tables `pages/printable-report.md` declares: the every-order
 * table and the raw feed.
 */
const REPORT_RESULT_TABLES = 2;

/**
 * The rows the report's own table holds before printing. `main [role=status]`
 * is 0 before anything mounts, so it alone proves nothing; a positional read
 * before every result table is mounted names whichever table finished its
 * query first instead of the report's. Measured 2026-12-23: with the raw
 * feed's query finishing first, this read returned its 20 rows while the
 * first table in the page held 355.
 */
async function tableTotal(page: Page): Promise<number> {
  await expect(resultTables(page)).toHaveCount(REPORT_RESULT_TABLES);
  const footer = await resultTables(page)
    .first()
    .locator("..")
    .locator("..")
    .textContent();
  const total = footer?.match(/· (\d+) rows/)?.[1];
  if (total === undefined) throw new Error(`no row count in ${footer}`);
  return Number(total);
}

/** What the page looked like at the moment it asked the browser to print. */
interface PrintSnapshot {
  readonly paper: boolean;
  readonly rows: number;
  readonly scope: string | null;
  readonly tabTitles: readonly string[];
  readonly ready: number;
  readonly hosts: number;
  readonly axisInk: string | null;
}

/** Replaces the print dialog with a snapshot of the page it would print. */
async function captureAtPrint(page: Page): Promise<void> {
  await page.evaluate(() => {
    // The chart host carries its ECharts instance for tests; the first axis
    // label's ink is how the applied theme is observable from here.
    type ChartHost = HTMLDivElement & {
      echartsInstance?: {
        getOption(): { xAxis?: readonly { axisLabel?: { color?: string } }[] };
      };
    };
    const axisInk = (host: ChartHost | null): string | null =>
      host?.echartsInstance?.getOption().xAxis?.[0]?.axisLabel?.color ?? null;
    const snapshot = {
      paper: document.documentElement.hasAttribute("data-print-paper"),
      rows: 0,
      scope: null as string | null,
      tabTitles: [] as string[],
      ready: 0,
      hosts: 0,
      axisInk: null as string | null,
    };
    (window as unknown as { __printState: typeof snapshot }).__printState =
      snapshot;
    // `window.print` is a read-only accessor in Chromium: a plain
    // assignment is dropped silently and the real dialog would never
    // report what it captured.
    Object.defineProperty(window, "print", {
      configurable: true,
      writable: true,
      value: () => {
        const host = document.querySelector<ChartHost>("[data-echarts-theme]");
        Object.assign(snapshot, {
          paper: document.documentElement.hasAttribute("data-print-paper"),
          rows:
            document.querySelector("main table")?.querySelectorAll("tbody tr")
              .length ?? 0,
          scope:
            document.querySelector("[data-print-scope]")?.textContent ?? null,
          tabTitles: [
            ...document.querySelectorAll('[data-slot="print-tab-title"]'),
          ].map((element) => element.textContent ?? ""),
          ready: document.querySelectorAll("[data-echarts-ready]").length,
          hosts: document.querySelectorAll("[data-echarts-theme]").length,
          axisInk: axisInk(host),
        });
      },
    });
  });
}

async function printSnapshot(page: Page): Promise<PrintSnapshot> {
  return page.evaluate(
    () => (window as unknown as { __printState: PrintSnapshot }).__printState,
  );
}

/**
 * Opens the report at a settled screen, then switches to the print layout the
 * way the browser's own print command does: print media plus `beforeprint`.
 */
async function openPrintView(page: Page, url: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main [role=status]")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeprint"));
  });
}

test("print media hides the chrome, unclamps the page and avoids splitting a block", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReview(page, biacDev.url, {
    viewport: { width: 1440, height: 900 },
    heading: true,
    combobox: "Region",
  });

  await page.emulateMedia({ media: "print" });

  // Every piece of app chrome declares itself `data-chrome`; the filter bar
  // is interactive chrome even though it sits in the page.
  const chrome = page.locator("[data-chrome]");
  expect(await chrome.count()).toBeGreaterThan(3);
  await expect(chrome.locator("visible=true")).toHaveCount(0);
  await expect(page.locator("[data-filter-bar]")).toBeHidden();
  // Nothing is narrowed here, so the sheet carries no scope line.
  await expect(page.locator("[data-print-scope]")).toHaveCount(0);

  // On screen the sidebar holds the content column at `lg:pl-72`; paper has
  // no sidebar, so the column starts at the page margin.
  expect(await computed(page, "[data-app-content]", "padding-left")).toBe(
    "0px",
  );

  // A block keeps itself on one sheet, and a heading never ends a page.
  expect(await computed(page, "main > div", "break-inside")).toBe("avoid");
  expect(await computed(page, "main h2", "break-after")).toBe("avoid");
  expect(await computed(page, "thead", "display")).toBe("table-header-group");

  // Backgrounds and series colours are part of the page, not a printer
  // economy setting that drops them.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue(
        "print-color-adjust",
      ),
    ),
  ).toBe("exact");

  expect(errors).toEqual([]);
});

test("the Print control prepares the whole report, then prints it", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/printable-report/?region=West`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Printable report" }),
  ).toBeVisible();
  await expect(page.locator("main [role=status]")).toHaveCount(0);
  const total = await tableTotal(page);
  expect(total).toBeGreaterThan(10);

  await captureAtPrint(page);
  await page.getByRole("button", { name: "Print" }).click();

  await expect
    .poll(async () => (await printSnapshot(page)).rows, { timeout: 70_000 })
    .toBeGreaterThan(0);
  const at = await printSnapshot(page);

  expect(at.paper).toBe(true);
  expect(at.rows).toBe(total);
  expect(at.scope).toContain("Region: West");
  expect(at.tabTitles).toEqual(["Revenue by week", "Orders by week"]);
  expect(at.hosts).toBeGreaterThan(0);
  expect(at.ready).toBe(at.hosts);
  // The paper copy draws in the light theme: the reader's dark ink
  // (stone-100, #f5f5f4) would vanish on white paper.
  expect(at.axisInk?.toLowerCase()).toBe("#57534e");

  // Printing is over: the screen is back to one page of rows and its theme.
  await expect
    .poll(async () =>
      page.locator("main table").first().locator("tbody tr").count(),
    )
    .toBe(10);
  expect(
    await page.evaluate(() =>
      document.documentElement.hasAttribute("data-print-paper"),
    ),
  ).toBe(false);
  expect(errors).toEqual([]);
});

test("the browser's own print puts the light set on the page", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/printable-report/`);
  await expect(page.locator("main [role=status]")).toHaveCount(0);
  const total = await tableTotal(page);

  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeprint"));
  });

  await expect(
    page.locator("main table").first().locator("tbody tr"),
  ).toHaveCount(total);
  expect(
    await page.evaluate(() =>
      document.documentElement.hasAttribute("data-print-paper"),
    ),
  ).toBe(true);

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  await expect(
    page.locator("main table").first().locator("tbody tr"),
  ).toHaveCount(10);
  expect(
    await page.evaluate(() =>
      document.documentElement.hasAttribute("data-print-paper"),
    ),
  ).toBe(false);
  expect(errors).toEqual([]);
});

test("a dark reader's browser print is dark ink on white, charts included", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/printable-report/`);
  await page.locator('button[aria-label="Switch to dark mode"]').click();
  await expect(page.locator("main [role=status]")).toHaveCount(0);
  await expect(page.locator("html.dark")).toHaveCount(1);

  await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeprint"));
  });

  // A sheet is white whatever the reader's mode, so the ink must be the
  // light set's: #1c1917 body, #57534e chart axis labels, both ≥ 4.5:1.
  const ink = await page.evaluate(() => {
    type ChartHost = HTMLDivElement & {
      echartsInstance?: {
        getOption(): { xAxis?: readonly { axisLabel?: { color?: string } }[] };
      };
    };
    const host = document.querySelector<ChartHost>("[data-echarts-theme]");
    return {
      body: getComputedStyle(document.querySelector("main p")!).color,
      value: getComputedStyle(
        document.querySelector("main [data-kpi-value]") ?? document.body,
      ).color,
      axis:
        host?.echartsInstance?.getOption().xAxis?.[0]?.axisLabel?.color ?? null,
      background: getComputedStyle(document.body).backgroundColor,
    };
  });
  for (const colour of [ink.body, ink.axis, ink.background]) {
    expect(colour, JSON.stringify(ink)).not.toBeNull();
  }
  expect(contrastOnWhite(ink.body!)).toBeGreaterThanOrEqual(4.5);
  expect(contrastOnWhite(ink.axis!)).toBeGreaterThanOrEqual(4.5);
  expect(errors).toEqual([]);
});

test("every chart is laid out at its host's print width", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openPrintView(page, `${biacDev.url}/orders-dashboard/`);

  const widths = await page.evaluate(() => {
    type ChartHost = HTMLDivElement & {
      echartsInstance?: { getWidth(): number; getHeight(): number };
    };
    return [
      ...document.querySelectorAll<ChartHost>("[data-echarts-theme]"),
    ].map((host) => ({
      chart: Math.round(host.echartsInstance?.getWidth() ?? -1),
      host: Math.round(host.getBoundingClientRect().width),
      ready: host.hasAttribute("data-echarts-ready"),
    }));
  });
  expect(widths.length).toBeGreaterThan(5);
  for (const width of widths) {
    expect(width, JSON.stringify(widths)).toMatchObject({ ready: true });
    expect(Math.abs(width.chart - width.host)).toBeLessThanOrEqual(1);
  }

  // The full x domain prints: the weekly chart's thirteen categories.
  const categories = await page.evaluate(() => {
    type ChartHost = HTMLDivElement & {
      echartsInstance?: {
        getOption(): {
          xAxis?: readonly { data?: readonly unknown[] }[];
          series?: readonly { data?: readonly unknown[] }[];
        };
      };
    };
    const hosts = [
      ...document.querySelectorAll<ChartHost>("[data-echarts-theme]"),
    ];
    return hosts.flatMap((host) => {
      const option = host.echartsInstance?.getOption();
      const axis = option?.xAxis?.[0]?.data?.length;
      const series = option?.series?.[0]?.data?.length;
      return [axis, series].filter(
        (length): length is number => typeof length === "number",
      );
    });
  });
  expect(categories).toContain(13);
  expect(errors).toEqual([]);
});

test("a tab the reader never opened still prints its chart, full width", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${biacDev.url}/printable-report/`);
  await expect(page.locator("main [role=status]")).toHaveCount(0);

  await expect(page.locator('[data-slot="print-tab-panel"]')).toHaveCount(2);

  // On screen the closed panel is laid out but invisible, so its chart has
  // a box to paint in before any print asks for it.
  const closed = page.evaluate(() => {
    type ChartHost = HTMLDivElement & {
      echartsInstance?: { getWidth(): number };
    };
    const panel = document.querySelector<HTMLElement>(
      '[data-slot="print-tab-panel"][hidden]',
    );
    const host = panel?.querySelector<ChartHost>("[data-echarts-theme]");
    return {
      visibility: panel === null ? null : getComputedStyle(panel).visibility,
      width: panel?.getBoundingClientRect().width ?? 0,
      chart: Math.round(host?.echartsInstance?.getWidth() ?? -1),
      host: Math.round(host?.getBoundingClientRect().width ?? -1),
      ready: host?.hasAttribute("data-echarts-ready") ?? false,
    };
  });
  const closedPanel = await closed;
  expect(closedPanel).toMatchObject({ visibility: "hidden" });
  await expect(
    page.locator('[data-slot="print-tab-panel"][hidden] [data-echarts-ready]'),
  ).toHaveCount(1);
  expect(closedPanel.width).toBeGreaterThan(200);
  expect(Math.abs(closedPanel.chart - closedPanel.host)).toBeLessThanOrEqual(1);

  // Switched away from: the panel is hidden again, and its chart keeps the
  // width it will print at rather than collapsing.
  await page.getByRole("tab", { name: "Orders by week" }).click();
  const afterSwitch = await page.evaluate(() => {
    type ChartHost = HTMLDivElement & {
      echartsInstance?: { getWidth(): number };
    };
    const host = document.querySelector<ChartHost>("[data-echarts-theme]");
    return {
      chart: Math.round(host?.echartsInstance?.getWidth() ?? -1),
      host: Math.round(host?.getBoundingClientRect().width ?? -1),
    };
  });
  expect(Math.abs(afterSwitch.chart - afterSwitch.host)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("print media reveals every tab panel, a collapsed disclosure and hides a print group", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  // The rows and the scope line arrive with the browser's own print state;
  // the panel reveal is print CSS and needs no state at all.
  await openPrintView(page, `${biacDev.url}/printable-report/`);

  const panels = page.locator('[data-slot="print-tab-panel"]');
  await expect(panels).toHaveCount(2);
  for (const panel of await panels.all()) {
    await expect(panel).toBeVisible();
  }
  await expect(
    page.getByRole("heading", { level: 3, name: "Revenue by week" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 3, name: "Orders by week" }),
  ).toBeVisible();

  // A collapsed disclosure keeps its panel mounted, so paper shows it.
  await expect(page.getByText(/Revenue sums the order amounts/)).toBeVisible();

  // The group marked off-paper stays off it.
  await expect(page.getByText(/left off paper/)).toBeHidden();
  expect(errors).toEqual([]);
});
