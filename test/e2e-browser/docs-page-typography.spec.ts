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

test("a code fence too wide for a phone scrolls instead of hiding its text", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${biacDev.url}/sql/query-files`);
  await expect(
    page.getByRole("heading", { name: "Which files a page reads" }),
  ).toBeVisible();

  // A fence wider than a phone column must be readable in full: it scrolls
  // inside itself and takes the keyboard, so no message is cut off. Each
  // pre is measured through the element that actually scrolls it — the pre
  // itself for a plain fence, the div a highlighted one is wrapped in.
  const fences = await page.locator("main pre").evaluateAll((nodes) =>
    nodes.map((node) => {
      const parent = node.parentElement;
      const scroller =
        parent !== null &&
        /auto|scroll/.test(getComputedStyle(parent).overflowX)
          ? parent
          : node;
      const before = scroller.scrollLeft;
      scroller.scrollLeft = scroller.scrollWidth;
      const moved = scroller.scrollLeft - before;
      scroller.scrollLeft = before;
      return {
        text: (node.textContent ?? "").trim().slice(0, 24),
        overflow: scroller.scrollWidth - scroller.clientWidth,
        tabIndex: scroller.tabIndex,
        moved,
      };
    }),
  );

  expect(fences.length).toBeGreaterThan(5);
  const scrolling = fences.filter((fence) => fence.overflow > 0);
  expect(scrolling.length).toBeGreaterThan(0);
  expect(
    scrolling.filter((fence) => fence.tabIndex !== 0 || fence.moved <= 0),
  ).toEqual([]);
  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(pageOverflow).toBe(0);
  const widest = page
    .locator("main div.overflow-x-auto")
    .filter({ hasText: "Penguins per island" })
    .first();
  await widest.focus();
  await page.keyboard.press("ArrowRight");
  await expectKeyboardScrolled(widest);
  expect(errors).toEqual([]);
});
