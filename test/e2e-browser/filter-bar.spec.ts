import type { Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  test,
  urlParam,
} from "./dev-server.fixture.js";
import { contrastRatio, effectiveBackground } from "./contrast.js";
import {
  chartHosts,
  chartPoint,
  openWeeklyReviewCharts,
  optionAt,
} from "./echart-hosts.js";

/**
 * The `<FilterBar>` container on weekly-review, driven as a reader does:
 * scrolling docks it, `Filters` opens its inputs, and the inputs keep
 * writing their URL params from the docked card.
 */

/** weekly-review's bar controls, scoped to the sticky bar, not the ToC aside. */
function filterBarControls(page: Page) {
  return {
    bar: page.locator("div.sticky", { hasText: "Region" }),
    filters: page.getByRole("button", { name: "Filters", exact: true }),
    region: page.getByRole("combobox", { name: "Region" }),
    toggle: page.getByRole("switch", { name: "Large orders only" }),
  };
}

test("the FilterBar docks at 64px as one Filters row, holds the page still and its opened inputs keep writing", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}weekly-review`);

  // The bar is the sticky `div` holding the inputs — the TOC is sticky too
  // but is an `aside`, so the element scoping pins the bar alone.
  const { bar, filters, toggle } = filterBarControls(page);
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("Region");

  // At rest the bar is a framed common region — a card face with the
  // resting elevation — and it is page content: every input shown, no
  // trigger.
  await expect(bar).toHaveClass(/bg-card/);
  await expect(bar).toHaveClass(/shadow-elevation-1/);
  await expect(filters).toHaveCount(0);
  await expect(toggle).toBeVisible();
  // The bar is in flow, so what the page keeps is its height plus the
  // spacer after it. Read once Region's options have loaded: until then
  // the dropdown is narrower and the row can wrap differently.
  await expect(page.getByRole("combobox", { name: "Region" })).toBeEnabled();
  const heightHeldInFlow = () =>
    bar.evaluate((el) =>
      Math.round(
        el.getBoundingClientRect().height +
          el.nextElementSibling!.getBoundingClientRect().height,
      ),
    );
  const heightAtRest = await heightHeldInFlow();

  // Past the sentinel the bar docks 64px under the viewport top (its
  // default 4rem dock line, below the `h-12` header), lifts to the floating
  // elevation and shrinks to one `Filters` row with the inputs out of reach.
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(bar).toHaveClass(/shadow-elevation-3/);
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeHidden();
  const barBox = () =>
    bar.evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      return { top: Math.round(top), height: Math.round(height) };
    });
  expect((await barBox()).top).toBe(64);
  expect((await barBox()).height).toBeLessThanOrEqual(56);
  // The height it gave up is held, so nothing below it moved and the
  // scroll landed where it was asked to.
  expect(await heightHeldInFlow()).toBe(heightAtRest);
  expect(await page.evaluate(() => window.scrollY)).toBe(600);

  // Opened, the inputs keep their URL writes while pinned — a raw pointer
  // click at the pinned switch's coordinates, the reader's real gesture
  // (Playwright's locator click scroll-into-views the target first, which
  // a stuck sticky bar answers with its flow position).
  await filters.click();
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  const box = await toggle.boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect.poll(() => urlParam(page, "large_orders")).toBe("true");
  expect((await barBox()).top).toBe(64);
  expect((await barBox()).height).toBeLessThanOrEqual(56);
  expect(await heightHeldInFlow()).toBe(heightAtRest);

  // Back at the top the floating elevation drops as the sentinel
  // re-enters.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).toHaveClass(/shadow-elevation-1/);
  await expect(bar).not.toHaveClass(/shadow-elevation-3/);
  await expect(filters).toHaveCount(0);
  await expect(toggle).toBeChecked();
  expect(errors).toEqual([]);
});

test("at 375px the opened docked FilterBar stays open through a Region pick, fits half the viewport and closes on Escape", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  // A short phone: the panel's inputs outgrow half of its 667px height,
  // so the bound and the scroll inside the card are both exercised.
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(`${biacDev.url}weekly-review`);
  const { bar, filters, region } = filterBarControls(page);
  await expect(region).toBeEnabled();

  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await filters.click();

  // Bar row plus the opened card: at most half of the 667px viewport,
  // with the inputs that do not fit scrolling inside the card.
  const opened = await bar.evaluate((el) => {
    const card = el.lastElementChild!;
    return {
      height:
        card.getBoundingClientRect().bottom - el.getBoundingClientRect().top,
      scrolls: card.scrollHeight > card.clientHeight,
    };
  });
  expect(opened.height).toBeLessThanOrEqual(333.5);
  expect(opened.scrolls).toBe(true);

  // The option list is portaled outside the app root: picking from it is
  // not a press on the page around the bar, so the bar stays opened.
  await region.click();
  await page.getByRole("option", { name: "West" }).click();
  await expect.poll(() => urlParam(page, "region")).toBe("West");
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(region).toHaveText("West");

  await page.keyboard.press("Escape");
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(filters).toBeFocused();
  await expect(region).toBeHidden();
  expect(errors).toEqual([]);
});

test("the docked Filters row counts the applied inputs and drops the count when they are cleared", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}weekly-review`);
  const { filters, region, toggle } = filterBarControls(page);
  await expect(region).toBeEnabled();

  // Picked at rest, where the inputs are page content and no count shows.
  await region.click();
  await page.getByRole("option", { name: "West" }).click();
  await expect.poll(() => urlParam(page, "region")).toBe("West");

  // Region still has focus, so the bar docks opened; its row already says
  // one input narrows the page — as the button's description, so its name
  // is still `Filters`.
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(filters).toHaveAccessibleDescription("1 active");
  await expect(filters).toContainText("· 1");
  await toggle.click();
  await expect(filters).toHaveAccessibleDescription("2 active");

  // Collapsed, the inputs are out of reach and the count is what is left
  // of them.
  await page.keyboard.press("Escape");
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(region).toBeHidden();
  await expect(filters).toHaveAccessibleDescription("2 active");

  await filters.click();
  await toggle.click();
  await expect(filters).toHaveAccessibleDescription("1 active");

  await region.click();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect.poll(() => urlParam(page, "region")).toBeNull();
  await expect(filters).toHaveAccessibleDescription("");
  await expect(filters).toHaveText("Filters");
  expect(errors).toEqual([]);
});

/** weekly-review's bar and its applied-filter group. */
function appliedGroup(page: Page) {
  return page
    .locator("[data-filter-bar]")
    .getByRole("group", { name: "Applied filters" });
}

/** The docked row's group: chart clauses and Reset all while collapsed. */
function dockedGroup(page: Page) {
  return page
    .locator("[data-filter-bar]")
    .getByRole("group", { name: "Page filters" });
}

/** The visible page reset, whichever face (resting row or docked row) is up. */
function resetAll(page: Page) {
  return page
    .locator("[data-filter-bar]")
    .getByRole("button", { name: "Reset all" });
}

test("applied filters read as removable chips, and Reset all empties the URL", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}weekly-review?region=West&large_orders=true`);
  const group = appliedGroup(page);
  await expect(group).toContainText("Region: West");
  await expect(group).toContainText("Large orders only: On");

  const remove = group.getByRole("button", { name: "Remove Region filter" });
  const box = await remove.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(24);
  expect(box?.height).toBeGreaterThanOrEqual(24);

  // Each chip's text clears 4.5:1 on its tinted surface and its remove icon
  // clears 3:1, in both modes.
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const root = page.locator("html");
    if (colorScheme === "dark") await expect(root).toHaveClass(/dark/);
    else await expect(root).not.toHaveClass(/dark/);
    // The bar's background transitions between modes; measure once it has
    // settled on the mode's card token, not mid-fade.
    await expect
      .poll(() =>
        page
          .locator("[data-filter-bar]")
          .evaluate((el) => getComputedStyle(el).backgroundColor),
      )
      .toBe(colorScheme === "dark" ? "rgb(28, 25, 23)" : "rgb(255, 255, 255)");
    const chip = remove.locator("..");
    const text = await chip.evaluate((el) => getComputedStyle(el).color);
    const background = await effectiveBackground(chip);
    expect(await contrastRatio(page, text, background)).toBeGreaterThanOrEqual(
      4.5,
    );
    const icon = await remove.evaluate((el) => getComputedStyle(el).color);
    const iconBackground = await effectiveBackground(remove);
    expect(
      await contrastRatio(page, icon, iconBackground),
    ).toBeGreaterThanOrEqual(3);
  }

  await remove.click();
  await expect.poll(() => urlParam(page, "region")).toBeNull();
  await expect(group).not.toContainText("Region: West");
  await expect(
    group.getByRole("button", { name: "Remove Large orders only filter" }),
  ).toBeFocused();

  await resetAll(page).click();
  await expect.poll(() => new URL(page.url()).searchParams.size).toBe(0);
  await expect(group).toHaveCount(0);
  await expect(
    page.getByRole("switch", { name: "Large orders only" }),
  ).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("a chart click names its clause in the docked bar and its clear undims the chart", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDev.url);
  await chartHosts(page).nth(0).scrollIntoViewIfNeeded();
  const west = await chartPoint(page, 0, [0, 3000]);
  await page.mouse.click(west.x, west.y);

  // Session state: the URL stays bare, and the docked row names what the
  // gesture filtered on.
  await expect(page).toHaveURL(/weekly-review$/);
  const group = dockedGroup(page);
  await expect(group.getByText("Chart · region = West")).toBeVisible();
  // North's mark is dimmed in the published option while the clause holds.
  expect(Array.isArray((await optionAt(page, 0)).series[0]?.data?.[1])).toBe(
    false,
  );

  await group
    .getByRole("button", { name: "Clear chart selection region = West" })
    .click();

  await expect(group.getByText("Chart · region = West")).toHaveCount(0);
  await expect
    .poll(async () =>
      Array.isArray((await optionAt(page, 0)).series[0]?.data?.[1]),
    )
    .toBe(true);
  // The consumers re-query unfiltered: the scatter keeps all three series.
  await expect
    .poll(async () => (await optionAt(page, 1)).series.map((s) => s.name))
    .toEqual(["North", "South", "West"]);
  expect(errors).toEqual([]);
});

test("Reset all clears a URL filter and a chart clause together", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await openWeeklyReviewCharts(page, biacDev.url);
  await chartHosts(page).nth(0).scrollIntoViewIfNeeded();
  const west = await chartPoint(page, 0, [0, 3000]);
  await page.mouse.click(west.x, west.y);
  const docked = dockedGroup(page);
  await expect(docked.getByText("Chart · region = West")).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 0));
  const group = appliedGroup(page);
  await resetAll(page).click();

  await expect(group).toHaveCount(0);
  await expect(page).toHaveURL(/weekly-review$/);
  await expect
    .poll(async () =>
      Array.isArray((await optionAt(page, 0)).series[0]?.data?.[1]),
    )
    .toBe(true);
  expect(errors).toEqual([]);
});

test("at 375 the resting chip row wraps inside the bar with 24px targets and no page overflow", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(
    `${biacDev.url}weekly-review?region=West&large_orders=true&order=42`,
  );
  const group = appliedGroup(page);
  await expect(group).toBeVisible();
  await expect(group).toContainText("Region: West");
  await expect(group).toContainText("Large orders only: On");
  await expect(group).toContainText("Order id: 42");

  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBe(0);
  const barBox = await page.locator("[data-filter-bar]").boundingBox();
  const groupBox = await group.boundingBox();
  expect(groupBox!.width).toBeLessThanOrEqual(barBox!.width);
  for (const name of [
    "Remove Region filter",
    "Remove Large orders only filter",
    "Remove Order id filter",
  ]) {
    const box = await group.getByRole("button", { name }).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(24);
    expect(box?.height).toBeGreaterThanOrEqual(24);
  }

  await resetAll(page).click();
  await expect.poll(() => new URL(page.url()).searchParams.size).toBe(0);
  await expect(group).toHaveCount(0);
  expect(errors).toEqual([]);
});
