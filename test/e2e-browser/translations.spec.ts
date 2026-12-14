import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import {
  PAGE_SWAP_LOGGED_PATH,
  rewriteUntilServerLogs,
} from "../lib/write-until-logged.js";
import {
  collectConsoleErrors,
  expect,
  firstRowCells,
  resultTables,
  test,
} from "./dev-server.fixture.js";
import { expectProbeSurvived } from "./in-place-edit.js";
import { chooseLanguage, documentLanguage } from "./language-menu.js";
import { breakPageSource } from "./source-position.js";

// The /weekly-review headings and titles the example project reads from
// translations.yaml, in page order.
const EN_HEADINGS = [
  "Weekly review",
  "Overview",
  "Regional split",
  "Order mix",
  "Order size",
  "Row check",
  "Trend lines",
  "By region",
  "Takeaways",
];
const FR_HEADINGS = [
  "Revue hebdomadaire",
  "Vue d'ensemble",
  "Répartition régionale",
  "Composition des commandes",
  "Taille des commandes",
  "Vérification des lignes",
  "Tendances",
  "Par région",
  "À retenir",
];

function headings(page: Page) {
  return page.locator("main h1, main h2");
}

/** Saves translations.yaml with `fr` declared first: French becomes the default. */
function frenchFirst(source: string): string {
  const frStart = source.indexOf("\nfr:\n");
  const header = source.slice(0, source.indexOf("en:\n"));
  const en = source.slice(header.length, frStart + 1);
  return `${header}${source.slice(frStart + 1)}${en}`;
}

async function saveTranslations(
  biacDevMutable: { projectDir: string; log(): readonly string[] },
  edit: (source: string) => string,
): Promise<void> {
  const file = join(biacDevMutable.projectDir, "translations.yaml");
  const source = edit(readFileSync(file, "utf8"));
  await rewriteUntilServerLogs({
    rewrite: () => writeFileSync(file, source),
    log: biacDevMutable.log,
    loggedPath: PAGE_SWAP_LOGGED_PATH,
    attemptMs: 3_000,
    timeoutMs: 20_000,
  });
}

test("weekly-review reads its headings and titles in the first declared language", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);

  await page.goto(`${biacDevMutable.url}weekly-review`);

  await expect(headings(page)).toHaveText(EN_HEADINGS);
  await expect(page.getByText("Search regions", { exact: true })).toBeVisible();
  await expect(page.locator("main h3")).toContainText([
    "Region by week",
    "Quarter detail",
  ]);
  expect(errors).toEqual([]);
});

test("saving a French-first translations.yaml swaps the page to French in place", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  await expect(headings(page)).toHaveText(EN_HEADINGS);
  await page.evaluate(() => {
    (window as unknown as { __probe: string }).__probe = "kept";
  });

  await saveTranslations(biacDevMutable, frenchFirst);

  await expect(headings(page)).toHaveText(FR_HEADINGS);
  // The shell heard of the new first language without a reload.
  await expect.poll(() => documentLanguage(page)).toBe("fr");
  // fr leaves `methodology` out, so it shows its en value.
  await expect(
    page.getByRole("button", { name: "Methodology", exact: true }),
  ).toBeVisible();
  await expectProbeSurvived(page);
  expect(errors).toEqual([]);
});

/** The west_orders fence's result: the last live table on /weekly-review. */
function westOrders(page: Page) {
  return resultTables(page).last();
}

test("a sql fence binds its translation, apostrophe and all, in place", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  await expect(westOrders(page).locator("tbody tr")).toHaveCount(1);
  expect(await firstRowCells(westOrders(page))).toEqual(["West", "140"]);

  await saveTranslations(biacDevMutable, frenchFirst);

  await expect(westOrders(page).locator("tbody td").first()).toHaveText(
    "l'Ouest",
  );
  expect(await firstRowCells(westOrders(page))).toEqual(["l'Ouest", "140"]);
  expect(errors).toEqual([]);
});

test("picking Français in the header menu translates the page in place and keeps the choice", async ({
  page,
  biacDevMutable,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDevMutable.url}weekly-review`);
  await expect(headings(page)).toHaveText(EN_HEADINGS);
  expect(await documentLanguage(page)).toBe("en");

  await chooseLanguage(page, "Français");

  await expect(headings(page)).toHaveText(FR_HEADINGS);
  expect(new URL(page.url()).searchParams.get("lang")).toBe("fr");
  expect(await documentLanguage(page)).toBe("fr");
  // fr leaves `methodology` out, so it shows its en value.
  await expect(
    page.getByRole("button", { name: "Methodology", exact: true }),
  ).toBeVisible();
  await expect(westOrders(page).locator("tbody td").first()).toHaveText(
    "l'Ouest",
  );
  await page.getByRole("button", { name: "Language" }).click();
  await expect(
    page.getByRole("menuitemradio", { name: "Français" }),
  ).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(headings(page)).toHaveText(FR_HEADINGS);

  // No ?lang= — the stored choice applies.
  await page.goto(`${biacDevMutable.url}weekly-review`);
  await expect(headings(page)).toHaveText(FR_HEADINGS);
  expect(await documentLanguage(page)).toBe("fr");
  expect(errors).toEqual([]);
});

test("?lang= names the page language and outranks the stored choice", async ({
  page,
  biacDevMutable,
}) => {
  await page.goto(`${biacDevMutable.url}weekly-review`);
  await chooseLanguage(page, "Français");
  await expect(headings(page)).toHaveText(FR_HEADINGS);

  await page.goto(`${biacDevMutable.url}weekly-review?lang=en`);

  await expect(headings(page)).toHaveText(EN_HEADINGS);
  expect(await documentLanguage(page)).toBe("en");
});

test("a sql fence naming an unknown translation key shows the token", async ({
  page,
  biacDevMutable,
}) => {
  const pageFile = join(biacDevMutable.projectDir, "pages/weekly-review.md");
  writeFileSync(
    pageFile,
    readFileSync(pageFile, "utf8").replace(
      "{{$translations.region_west}}",
      "{{$translations.region_wst}}",
    ),
  );

  await page.goto(`${biacDevMutable.url}weekly-review`);

  await expect(
    page.getByText(
      "Undefined translation key {{$translations.region_wst}} — expected a key of translations.yaml whose value is text",
    ),
  ).toBeVisible();
});

test("a misspelled translation key fails the page at its line", async ({
  page,
  biacDevMutable,
}) => {
  const pageFile = join(biacDevMutable.projectDir, "pages/weekly-review.md");
  // The key is reported where `$translations` stands: `## {` is four columns.
  const at = breakPageSource(
    pageFile,
    "## {$translations.overview}",
    "## {$translations.overveiw}",
    (_source, offset) => offset + 4,
  );

  await page.goto(`${biacDevMutable.url}weekly-review`);

  const alert = page.getByRole("alert");
  await expect(alert).toContainText("This page failed to compile");
  await expect(alert).toContainText(
    `pages/weekly-review.md:${at.line}:${at.column}`,
  );
  await expect(alert).toContainText(
    "Undefined translation key: $translations.overveiw (did you mean $translations.overview?)",
  );
});

test("a malformed translations.yaml fails the page naming the file's line", async ({
  page,
  biacDevMutable,
}) => {
  const file = join(biacDevMutable.projectDir, "translations.yaml");
  writeFileSync(
    file,
    readFileSync(file, "utf8").replace("  overview:", " overview:"),
  );

  await page.goto(`${biacDevMutable.url}weekly-review`);

  const alert = page.getByRole("alert");
  await expect(alert).toContainText("This page failed to compile");
  await expect(alert).toContainText(/Invalid translations\.yaml:\d+:\d+/);
});
