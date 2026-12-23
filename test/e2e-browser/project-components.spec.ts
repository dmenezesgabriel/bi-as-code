import { join } from "node:path";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import {
  expectProbeSurvived,
  markPageProbe,
  rewriteProjectFile,
} from "./in-place-edit.js";

/**
 * The shipped project's own components, as a reader meets them on
 * `/reusable-components`: one file feeds two cards, and the component that
 * declares its own fence gets one copy of it per call site.
 */
const PAGE = "pages/reusable-components.md";
const CARD = "components/KpiCard.md";

test("a page renders one card per call site, each over its own query", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}reusable-components`);

  await expect(
    page.getByRole("heading", { level: 1, name: "Reusable components" }),
  ).toBeVisible();
  await expect(page.locator("main [data-kpi-title]")).toHaveText([
    "Revenue, this quarter",
    "Orders, this quarter",
  ]);

  // Same fence, two columns: the figures differ, so each card resolved its own value.
  const figures = page.locator("main [data-kpi-value]");
  await expect(figures).toHaveCount(2);
  const [revenue, orders] = await figures.allTextContents();
  expect(revenue).toMatch(/^\$/);
  expect(orders).not.toBe(revenue);

  // The twice-called component's own fence never collided: each call site
  // drew its own series, labeled from the region its call site passed.
  const sparklineLabels = await page
    .locator("main svg[role=img]")
    .evaluateAll((marks) =>
      marks.map((mark) => mark.getAttribute("aria-label")),
    );
  expect(sparklineLabels).toEqual([
    "West revenue, week by week",
    "North revenue, week by week",
  ]);
  const seriesPaths = await page
    .locator("main svg[role=img] path")
    .evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
  expect(seriesPaths).toHaveLength(2);
  expect(seriesPaths[0]).not.toBe(seriesPaths[1]);

  expect(errors).toEqual([]);
});

test("a component edit reaches every call site in place, with no reload", async ({
  page,
  biacDevMutable,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}reusable-components`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Reusable components" }),
  ).toBeVisible();
  await markPageProbe(page);

  const file = join(biacDevMutable.projectDir, CARD);
  const original = await rewriteProjectFile({
    file,
    log: biacDevMutable.log,
    edit: (markdown) => `${markdown}\nEdited while the page was open.\n`,
  });

  // One file, two call sites: the edit lands twice.
  await expect(page.getByText("Edited while the page was open.")).toHaveCount(
    2,
  );
  await expectProbeSurvived(page);

  await rewriteProjectFile({
    file,
    log: biacDevMutable.log,
    edit: () => original,
  });
  await expect(page.getByText("Edited while the page was open.")).toHaveCount(
    0,
  );
  expect(errors).toEqual([]);
});

test("a call site that drops a required attribute fails the page at the attribute, naming the component file", async ({
  page,
  biacDevMutable,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}reusable-components`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Reusable components" }),
  ).toBeVisible();

  const file = join(biacDevMutable.projectDir, PAGE);
  const original = await rewriteProjectFile({
    file,
    log: biacDevMutable.log,
    edit: (markdown) =>
      markdown.replace('<KpiCard title="Revenue, this quarter" ', "<KpiCard "),
  });

  const alert = page.getByRole("alert");
  await expect(alert).toContainText("This page failed to compile");
  await expect(alert).toContainText(/pages\/reusable-components\.md:\d+:\d+/);
  await expect(alert).toContainText('<KpiCard> needs "title"');
  await expect(alert).toContainText("components/KpiCard.md");

  await rewriteProjectFile({
    file,
    log: biacDevMutable.log,
    edit: () => original,
  });
  await expect(
    page.getByRole("heading", { level: 1, name: "Reusable components" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});
