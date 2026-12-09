import { test } from "./dev-server.fixture.js";

const COLOR_SCHEMES = ["light", "dark"] as const;
type ColorScheme = (typeof COLOR_SCHEMES)[number];

/**
 * Registers the same suite once per colour scheme, with the scheme applied
 * to every test inside it. The label (`light mode` / `dark mode`) is part of
 * the test id, so a failure names the scheme it happened in.
 *
 * @example
 * describePerColorScheme((scheme) => {
 *   test("the tokens paint", async ({ page }) => {
 *     await expectProbes(page, PROBES, TOKENS[scheme]);
 *   });
 * });
 */
export function describePerColorScheme(
  defineSuite: (scheme: ColorScheme) => void,
): void {
  for (const scheme of COLOR_SCHEMES) {
    test.describe(`${scheme} mode`, () => {
      test.use({ colorScheme: scheme });
      defineSuite(scheme);
    });
  }
}
