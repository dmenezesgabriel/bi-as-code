import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";

test.use({ biacProject: "docs" });

test("a print group hides on paper and a page break asks for a new sheet", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.emulateMedia({ media: "print" });

  await page.goto(`${biacDev.url}/layout/print-group`);
  await expect(page.locator("main h1")).toBeVisible();
  // The kept group prints its chart and its note.
  await expect(page.locator("main [data-echarts-ready]").first()).toBeVisible();
  // The group with `hide` keeps its filter input off the sheet.
  await expect(
    page.locator("main").getByRole("combobox", { name: "Species" }),
  ).toBeHidden();

  await page.goto(`${biacDev.url}/layout/page-break`);
  await expect(page.locator("main h1")).toBeVisible();
  expect(
    await page
      .locator("[data-page-break]")
      .evaluate((element) => getComputedStyle(element).breakAfter),
  ).toBe("page");
  expect(errors).toEqual([]);
});

test("a closed accordion item prints every panel", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}/layout/accordion`);
  await expect(page.locator("main h1")).toBeVisible();

  await page.emulateMedia({ media: "print" });

  const panels = page.locator('[data-slot="print-disclosure"]');
  expect(await panels.count()).toBeGreaterThan(0);
  for (const panel of await panels.all()) {
    await expect(panel).toBeVisible();
  }
  expect(errors).toEqual([]);
});
