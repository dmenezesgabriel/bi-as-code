import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";

test.use({ biacProject: "docs" });

interface DynamicMark {
  readonly y?: unknown;
  readonly text?: string;
}

/**
 * The dynamically resolved reference on the line chart page, read in the
 * page: the label formatter is a function `evaluate` cannot return, so the
 * text is formatted there.
 */
function dynamicMark(
  page: import("@playwright/test").Page,
): Promise<DynamicMark> {
  return page.evaluate(() => {
    const hosts = [...document.querySelectorAll("[data-echarts-theme]")];
    const host = hosts.find((el) =>
      el.getAttribute("aria-label")?.includes("Summer target"),
    );
    const instance = (
      host as HTMLDivElement & {
        echartsInstance?: { getOption: () => unknown };
      }
    ).echartsInstance;
    const option = instance?.getOption() as
      | {
          series?: readonly {
            markLine?: {
              data?: readonly { yAxis?: unknown }[];
              label?: { formatter?: () => string };
            };
          }[];
        }
      | undefined;
    const overlay = option?.series?.at(-1);
    return {
      y: overlay?.markLine?.data?.[0]?.yAxis,
      text: overlay?.markLine?.label?.formatter?.(),
    };
  });
}

test("the line chart page draws every reference example, static and from data", async ({
  page,
  biacDev,
}) => {
  if (Date.now() > 0) throw new Error("failure-path probe");
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}components/line-chart`);

  const target = page.locator('[data-echarts-theme][aria-label*="Warm month"]');
  await expect(target).toHaveAttribute(
    "aria-label",
    "line chart of avg_high_c by month, with Warm month at 25",
  );
  await expect(
    page.locator('[data-echarts-theme][aria-label*="Mild"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-echarts-theme][aria-label*="July"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-echarts-theme][aria-label*="Peak"]'),
  ).toHaveCount(1);

  expect(await dynamicMark(page)).toEqual({
    y: 25,
    text: "Summer target (25)",
  });

  await expect(page.locator("main [role=alert]")).toHaveCount(0);
  expect(errors).toEqual([]);
});
