import { readRootToken } from "./contrast.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";

/**
 * The chrome's motion rhythm is one decision, so it is read where a reader
 * experiences it: the document's own custom properties, before and after the
 * OS-level reduce-motion preference.
 */
test("the chrome's motion rhythm is one token pair, and reduce motion zeroes it", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}orders-dashboard`);

  expect(await readRootToken(page, "--motion-duration")).toBe("150ms");
  expect(await readRootToken(page, "--motion-ease")).toMatch(/^cubic-bezier\(/);

  await page.emulateMedia({ reducedMotion: "reduce" });

  expect(await readRootToken(page, "--motion-duration")).toBe("0s");
  expect(await readRootToken(page, "--motion-ease")).toMatch(/^cubic-bezier\(/);
  expect(errors).toEqual([]);
});
