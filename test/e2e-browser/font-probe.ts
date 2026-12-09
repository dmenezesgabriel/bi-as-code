import type { Page, Response } from "@playwright/test";

/** One `.woff2` a page fetched: where from, whether it landed, how big. */
export interface FontLoad {
  readonly url: string;
  readonly status: number;
  readonly bytes: number;
}

/**
 * Every `.woff2` response the page requests, body included, as promises so a
 * test reads the sizes after the load settles. Wire it before `goto`.
 *
 * @example
 * const loads = trackFontLoads(page);
 * await page.goto(url);
 * expect(await Promise.all(loads)).toHaveLength(2);
 */
export function trackFontLoads(page: Page): Promise<FontLoad>[] {
  const loads: Promise<FontLoad>[] = [];
  const record = (response: Response): void => {
    if (!new URL(response.url()).pathname.endsWith(".woff2")) return;
    loads.push(
      response
        .body()
        .catch(() => Buffer.alloc(0))
        .then((body) => ({
          url: response.url(),
          status: response.status(),
          bytes: body.length,
        })),
    );
  };
  page.on("response", record);
  return loads;
}

/**
 * The first family of a computed `font-family` stack, unquoted: what the
 * browser matched first, before its fallbacks. Chromium serializes a family
 * name unquoted or quoted depending on the name, so a test compares this
 * rather than the whole stack.
 *
 * @example
 * firstFontFamily('"Geist", ui-sans-serif, system-ui'); // "Geist"
 */
export function firstFontFamily(stack: string): string {
  const [family = ""] = stack.split(",");
  return family.trim().replace(/^"|"$/g, "");
}
