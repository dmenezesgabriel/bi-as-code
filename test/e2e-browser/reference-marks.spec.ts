import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import {
  axisLabels,
  readyCharts,
  WEEKLY_REVIEW_CHART_COUNT,
} from "./echart-hosts.js";

interface RevenueMark {
  readonly type?: string;
  readonly silent?: boolean;
  readonly y?: unknown;
  readonly text?: string;
  readonly legends: number;
  readonly max?: number;
}

/**
 * The revenue chart's reference overlay, read inside the page: echarts'
 * `getOption()` carries the label's formatter as a function, which Playwright
 * cannot serialize across `evaluate`, so the text is formatted in there.
 */
function revenueMark(
  page: import("@playwright/test").Page,
): Promise<RevenueMark> {
  return page.evaluate(() => {
    const hosts = [...document.querySelectorAll("[data-echarts-theme]")];
    const host = hosts.find((el) =>
      el.getAttribute("aria-label")?.includes("revenue by week"),
    );
    const instance = (
      host as HTMLDivElement & {
        echartsInstance?: { getOption: () => unknown };
      }
    ).echartsInstance;
    const option = instance?.getOption() as
      | {
          series?: readonly {
            type?: string;
            silent?: boolean;
            markLine?: {
              data?: readonly { yAxis?: unknown }[];
              label?: { formatter?: () => string };
            };
          }[];
          legend?: readonly unknown[];
          yAxis?: readonly {
            max?: number | ((extent: { min: number; max: number }) => number);
          }[];
        }
      | undefined;
    const series = option?.series ?? [];
    const overlay = series.at(-1);
    const max = option?.yAxis?.[0]?.max;
    return {
      type: overlay?.type,
      silent: overlay?.silent,
      y: overlay?.markLine?.data?.[0]?.yAxis,
      text: overlay?.markLine?.label?.formatter?.(),
      legends: option?.legend?.length ?? 0,
      max: typeof max === "function" ? max({ min: 0, max: 1430 }) : max,
    };
  });
}

test("the revenue chart draws its plan line as a silent annotation", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);

  const host = page.locator(
    '[data-echarts-theme][aria-label*="revenue by week"]',
  );
  await expect(host).toHaveAttribute(
    "aria-label",
    "line chart of revenue by week, with Weekly plan at $1,200",
  );

  // The plan line sits inside the data's extent, so the value axis must read
  // exactly as the unmarked chart does: round ticks, never the raw extremes.
  const hostIndex = await page.evaluate(() =>
    [...document.querySelectorAll("[data-echarts-theme]")].findIndex((el) =>
      el.getAttribute("aria-label")?.includes("revenue by week"),
    ),
  );
  const labels = await axisLabels(page, hostIndex, "yAxis", { painted: true });
  const values = labels.map((label) => Number(label.replace(/[^0-9.-]/g, "")));
  expect(values.length).toBeGreaterThan(1);
  const step = values[1]! - values[0]!;
  expect(step).toBeGreaterThan(0);
  // echarts' own nice interval is 1, 2, 3 or 5 times a power of ten.
  const leadingDigit = Math.round(step / 10 ** Math.floor(Math.log10(step)));
  expect([1, 2, 3, 5]).toContain(leadingDigit);
  for (const value of values) expect(value % step).toBe(0);
  expect(values.at(-1)).toBeGreaterThanOrEqual(1200);

  const mark = await revenueMark(page);
  expect(mark).toMatchObject({
    type: "line",
    silent: true,
    y: 1200,
    text: "Weekly plan ($1,200)",
    legends: 0,
  });
  // The inside mark authors no bound: the axis stays echarts' own extent.
  expect(mark.max).toBeUndefined();
  expect(errors).toEqual([]);
});
