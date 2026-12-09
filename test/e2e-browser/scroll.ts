import type { Locator } from "@playwright/test";
import { expect } from "./dev-server.fixture.js";

/**
 * A focused horizontal scroller took the arrow key and moved. A wide table
 * or code fence must scroll inside itself, not the page; keyboard support is
 * the half a screenshot cannot show.
 *
 * @example
 * await scroller.focus();
 * await page.keyboard.press("ArrowRight");
 * await expectKeyboardScrolled(scroller);
 */
export async function expectKeyboardScrolled(scroller: Locator): Promise<void> {
  await expect(scroller).toBeFocused();
  await expect
    .poll(() => scroller.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
}
