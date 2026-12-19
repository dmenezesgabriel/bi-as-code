import type { Page } from "@playwright/test";
import { expect } from "./dev-server.fixture.js";

/**
 * Picks a language from the header's language menu by its native name, as a
 * reader does: open the menu, click the item.
 *
 * @example
 * await chooseLanguage(page, "Français");
 */
export async function chooseLanguage(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("menuitemradio", { name }).click();
}

/**
 * Opens the header's language menu and asserts `name` is the checked
 * language, then closes it.
 *
 * @example
 * await expectCheckedLanguage(page, "Français");
 */
export async function expectCheckedLanguage(
  page: Page,
  name: string,
): Promise<void> {
  await page.getByRole("button", { name: "Language" }).click();
  await expect(page.getByRole("menuitemradio", { name })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Escape");
}

/** The language `<html lang>` declares. */
export function documentLanguage(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.lang);
}
