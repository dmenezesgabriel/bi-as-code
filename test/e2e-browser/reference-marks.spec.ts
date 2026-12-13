import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { readyCharts, WEEKLY_REVIEW_CHART_COUNT } from "./echart-hosts.js";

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

  const mark = await revenueMark(page);
  expect(mark).toMatchObject({
    type: "line",
    silent: true,
    y: 1200,
    text: "Weekly plan ($1,200)",
    legends: 0,
  });
  expect(mark.max).toBeGreaterThanOrEqual(1200);
  expect(errors).toEqual([]);
});
