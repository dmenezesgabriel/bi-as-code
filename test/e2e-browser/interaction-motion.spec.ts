import type { Page } from "@playwright/test";
import { readRootToken } from "./contrast.js";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
} from "./dev-server.fixture.js";
import { openOrdersDashboardCharts } from "./echart-hosts.js";

/**
 * The chrome's motion rhythm is one decision, so it is read where a reader
 * experiences it: the document's own custom properties, the popup that
 * inherits it, before and after the OS-level reduce-motion preference.
 */
test("the chrome's motion rhythm is one token pair, and reduce motion zeroes it", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}orders-dashboard`);

  expect(await readRootToken(page, "--motion-duration")).toBe("150ms");
  expect(await readRootToken(page, "--motion-ease")).toMatch(/^cubic-bezier\(/);

  await page.emulateMedia({ reducedMotion: "reduce" });

  expect(await readRootToken(page, "--motion-duration")).toBe("0s");
  expect(await readRootToken(page, "--motion-ease")).toMatch(/^cubic-bezier\(/);
  expect(errors).toEqual([]);
});

/** What a popup's own element computes, while it is open. */
interface PopupMotion {
  readonly duration: string;
  readonly origin: string;
  readonly property: string;
}

async function popupMotion(page: Page): Promise<PopupMotion> {
  return page.getByRole("menu").evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      duration: style.transitionDuration,
      origin: style.transformOrigin,
      property: style.transitionProperty,
    };
  });
}

test("a popup enters from its anchor on the one rhythm, leaves on it, and stops under reduce motion", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}orders-dashboard`);
  const trigger = page.getByRole("button", { name: "Language" });

  await trigger.click();
  const open = await popupMotion(page);
  expect(open.property).toContain("opacity");
  expect(open.property).toContain("scale");
  expect(open.duration).toBe("0.15s");
  expect(open.origin).not.toBe("50% 50%");

  const closedAt = Date.now();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(Date.now() - closedAt).toBeLessThan(600);
  await expect(trigger).toBeFocused();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.click();
  expect(await popupMotion(page)).toMatchObject({ duration: "0s" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("an orders row tints in when the reader points at it, on the one rhythm", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}weekly-review`);
  const row = resultTables(page).first().locator("tbody tr").first();
  await expect(row).toBeVisible();

  const rhythm = await row.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      duration: style.transitionDuration,
      properties: style.transitionProperty,
      resting: style.backgroundColor,
    };
  });
  expect(rhythm.properties).toContain("background-color");
  expect(rhythm.duration).toBe("0.15s");

  await row.hover();
  await expect
    .poll(() =>
      row.evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .not.toBe(rhythm.resting);
  expect(errors).toEqual([]);
});

/**
 * The box shadow a chart host's html tooltip computes after a tip is shown,
 * or `null` when the host has drawn no tooltip element yet.
 */
function tooltipShadow(page: Page, hostIndex: number): Promise<string | null> {
  return page.evaluate((index) => {
    const host = document.querySelectorAll<HTMLElement>("[data-echarts-theme]")[
      index
    ];
    if (host === undefined) throw new Error(`no chart host ${index}`);
    (
      host as unknown as {
        echartsInstance?: {
          dispatchAction(action: {
            type: string;
            seriesIndex: number;
            dataIndex: number;
          }): void;
        };
      }
    ).echartsInstance?.dispatchAction({
      type: "showTip",
      seriesIndex: 0,
      dataIndex: 0,
    });
    const tooltip = [...host.querySelectorAll("div")].find((element) =>
      /position: absolute/.test(element.getAttribute("style") ?? ""),
    );
    return tooltip === undefined ? null : getComputedStyle(tooltip).boxShadow;
  }, hostIndex);
}

/** What `--elevation-3` computes to on this page, read through a probe. */
function elevationThreeShadow(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.boxShadow = "var(--elevation-3)";
    document.body.append(probe);
    const shadow = getComputedStyle(probe).boxShadow;
    probe.remove();
    return shadow;
  });
}

test("a chart tooltip lifts on the page's elevation, in light and in dark", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openOrdersDashboardCharts(page, biacDev.url);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const shadow = await tooltipShadow(page, 2);
    const pageElevation = await elevationThreeShadow(page);

    expect(shadow, `the ${colorScheme} tooltip's shadow`).not.toBe("none");
    expect(shadow).toBe(pageElevation);
  }
  expect(errors).toEqual([]);
});
