import type { Page } from "@playwright/test";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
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
