import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { expectKeyboardScrolled } from "./scroll.js";

// The wide table lives on a docs guide, so this spec runs over the docs
// project. A file-level `test.use` is the only place the project option can
// sit: it is worker-scoped, so a `describe` cannot override it.
test.use({ biacProject: "docs" });

test("a markdown table too wide for a phone scrolls inside itself", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${biacDev.url}/ship/deploy-on-aws`);
  const scroller = page
    .locator("main > div:has(> table)")
    .filter({ hasText: "readonlyRootFilesystem" });
  await expect(scroller).toBeVisible();

  const scroll = await scroller.evaluate((node) => ({
    pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    scrollWidth: node.scrollWidth,
    clientWidth: node.clientWidth,
  }));
  await scroller.focus();
  await page.keyboard.press("ArrowRight");

  expect(scroll.pageOverflow).toBe(0);
  expect(scroll.scrollWidth).toBeGreaterThan(scroll.clientWidth);
  await expectKeyboardScrolled(scroller);
  expect(errors).toEqual([]);
});
