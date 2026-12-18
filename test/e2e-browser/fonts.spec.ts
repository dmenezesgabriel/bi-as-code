import type { Page } from "@playwright/test";
import { describePerColorScheme } from "./color-schemes.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { firstFontFamily, trackFontLoads } from "./font-probe.js";

// The two self-hosted faces measure 69,488 B (Geist) + 71,212 B (Geist Mono)
// from the geist 1.9.2 package. The cap holds that pair, not a third face.
const FONT_BUDGET_BYTES = 145 * 1024;

/** The pages the demo walks: prose, reports and the cross-filter scale. */
const ROUTES = ["", "weekly-review", "crossfilter-scale"] as const;

/**
 * Every request the page makes to an origin other than its own. No request
 * should leave the origin — DuckDB extensions load from the site's own
 * `_duckdb/` repository (ADR-0049) — and the font contract is that no
 * typeface leaves the origin.
 */
function trackExternalRequests(page: Page, origin: string): string[] {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith("http")) return;
    if (new URL(url).origin !== origin) external.push(url);
  });
  return external;
}

/** An external request that fetches a typeface. */
function isTypefaceRequest(url: string): boolean {
  return /\.(woff2?|ttf|otf)$/i.test(new URL(url).pathname);
}

/** The families the document's font set reports loaded, sans then mono. */
function loadedFaces(page: Page): Promise<boolean[]> {
  return page.evaluate(() => [
    document.fonts.check("16px Geist"),
    document.fonts.check("16px Geist Mono"),
  ]);
}

/** The first family of an element's computed `font-family`. */
async function firstFamily(page: Page, selector: string): Promise<string> {
  const stack = await page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!element) throw new Error(`expected a \`${target}\` element`);
    return getComputedStyle(element).fontFamily;
  }, selector);
  return firstFontFamily(stack);
}

describePerColorScheme(() => {
  for (const route of ROUTES) {
    test(`/${route} paints in the self-hosted Geist faces, two font requests, none external`, async ({
      page,
      biacDev,
    }) => {
      // Arrange
      const origin = new URL(biacDev.url).origin;
      const errors = collectConsoleErrors(page);
      const loads = trackFontLoads(page);
      const external = trackExternalRequests(page, origin);
      await page.setViewportSize({ width: 1440, height: 900 });

      // Act
      await page.goto(`${biacDev.url}${route}`);
      await expect
        .poll(() => loadedFaces(page), { message: "both faces load" })
        .toEqual([true, true]);

      // Assert
      expect(await firstFamily(page, "main")).toBe("Geist");
      const fetched = await Promise.all(loads);
      expect(fetched.length).toBeGreaterThan(0);
      expect(fetched.length).toBeLessThanOrEqual(2);
      expect(fetched.filter(({ status }) => status !== 200)).toEqual([]);
      expect(new Set(fetched.map(({ url }) => new URL(url).origin))).toEqual(
        new Set([origin]),
      );
      const total = fetched.reduce((sum, { bytes }) => sum + bytes, 0);
      expect(total).toBeGreaterThan(0);
      expect(total).toBeLessThanOrEqual(FONT_BUDGET_BYTES);
      expect(external.filter(isTypefaceRequest)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test("weekly-review at 375×812 loads the same faces and paints code in Geist Mono", async ({
    page,
    biacDev,
  }) => {
    // Arrange
    const errors = collectConsoleErrors(page);
    const loads = trackFontLoads(page);
    await page.setViewportSize({ width: 375, height: 812 });

    // Act
    await page.goto(`${biacDev.url}weekly-review`);
    await expect
      .poll(() => loadedFaces(page), { message: "both faces load" })
      .toEqual([true, true]);

    // Assert
    expect(await firstFamily(page, "main")).toBe("Geist");
    expect(await firstFamily(page, "main pre")).toBe("Geist Mono");
    expect(await Promise.all(loads)).toHaveLength(2);
    expect(errors).toEqual([]);
  });
});
