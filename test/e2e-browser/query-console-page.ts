import type { Locator, Page } from "@playwright/test";

/**
 * The dev-only console's route, spelled the way the app and its tools name
 * it. Resolved against a server's origin with `new URL(CONSOLE_ROUTE, url)`.
 */
export const CONSOLE_ROUTE = "/__biac/console/";

/**
 * The statement the demo types: per-region order counts, biggest first. Its
 * rows are the figures the example project's `/` counts in prose.
 */
export const STATEMENT =
  "select region, count(*) as orders from orders group by region order by orders desc";

/** The rows {@link STATEMENT} returns on the example project. */
export const THREE_ROWS = [
  { region: "West", orders: 140 },
  { region: "North", orders: 120 },
  { region: "South", orders: 95 },
];

/** The console's SQL editor, labelled for a screen reader as its section is. */
export function consoleEditor(page: Page): Locator {
  return page.getByRole("textbox", { name: "SQL statement" });
}

/** The result area: one face of empty, running, rows or error. */
export function resultPane(page: Page): Locator {
  return page.getByRole("region", { name: "Result" });
}

/**
 * Types `statement` over whatever the editor holds, as a reader who selects
 * all first would. The trailing Escape dismisses the SQL completion popup,
 * which otherwise covers the console a screenshot is meant to show.
 *
 * @example
 * await typeStatement(page, "delete from orders");
 */
export async function typeStatement(
  page: Page,
  statement: string,
): Promise<void> {
  await consoleEditor(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(statement);
  await page.keyboard.press("Escape");
}
