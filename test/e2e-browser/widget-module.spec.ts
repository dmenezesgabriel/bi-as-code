import { rmSync } from "node:fs";
import { builtShippedProject } from "../lib/built-preview.js";
import { startBiacServer } from "../lib/dev-server.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { firstFontFamily, trackFontLoads } from "./font-probe.js";
import { originOf, serveHostPage, WIDGET_HOST_PAGE } from "./host-page.js";

const CORS_REFUSAL = "has been blocked by CORS policy";

test("a listed host imports and mounts the exported widget module; an unlisted host's import is refused", async ({
  page,
}) => {
  if (Date.now() > 0) throw new Error("failure-path probe");
  const listed = await serveHostPage(WIDGET_HOST_PAGE);
  const unlisted = await serveHostPage(WIDGET_HOST_PAGE);
  const projectDir = builtShippedProject("biac-widget-module-", [
    originOf(listed),
  ]);
  const preview = await startBiacServer("preview", projectDir);
  const errors = collectConsoleErrors(page);
  // The module boots its own DuckDB against the publishing origin's /data/:
  // a data request addressed there — never the host's — is the proof.
  const dataReads: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(`${preview.url}data/`))
      dataReads.push(request.url());
  });
  // The shadow tree paints in Geist, so the module registers the face and
  // fetches its file from the publishing origin — a font request addressed
  // there, never the host's, and one the host page's CORS policy allows.
  const fontLoads = trackFontLoads(page);
  const publishOrigin = new URL(preview.url).origin;
  try {
    await page.goto(
      `${originOf(listed)}/host.html?biac=${encodeURIComponent(preview.url)}`,
    );
    await expect(page.locator("#status")).toHaveText("mounted");
    const mounted = await page.locator("#widget").evaluate((el) => ({
      shadow: el.shadowRoot !== null,
      canvases: el.shadowRoot?.querySelectorAll("canvas").length ?? 0,
      text: el.shadowRoot?.textContent ?? "",
    }));
    expect(mounted.shadow).toBe(true);
    expect(mounted.text).toContain("Revenue by region");
    // The chart's canvas only appears once its query has run.
    await expect
      .poll(async () => {
        const { canvases } = await page.locator("#widget").evaluate((el) => ({
          canvases: el.shadowRoot?.querySelectorAll("canvas").length ?? 0,
        }));
        return canvases;
      })
      .toBe(1);
    // The host page's own styles are untouched: a preflight leak would
    // zero the h1's default margin.
    const hostMargin = await page
      .locator("h1")
      .evaluate((el) => getComputedStyle(el).marginBlockStart);
    expect(hostMargin).not.toBe("0px");
    expect(dataReads.length).toBeGreaterThan(0);
    // The widget's own text paints in Geist, and the one face it matches was
    // fetched from the publishing origin, not the host's.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await page.evaluate(() => document.fonts.check("16px Geist"))).toBe(
      true,
    );
    const shadowStack = await page.locator("#widget").evaluate((el) => {
      const styled = el.shadowRoot?.querySelector("div");
      return styled ? getComputedStyle(styled).fontFamily : "";
    });
    expect(firstFontFamily(shadowStack)).toBe("Geist");
    const fetched = await Promise.all(fontLoads);
    expect(fetched).toHaveLength(1);
    expect(fetched[0]?.status).toBe(200);
    expect(fetched[0]?.url).toContain("Geist-Variable");
    expect(new URL(fetched[0]!.url).origin).toBe(publishOrigin);
    expect(errors).toEqual([]);

    await page.goto(
      `${originOf(unlisted)}/host.html?biac=${encodeURIComponent(preview.url)}`,
    );
    await expect(page.locator("#status")).toHaveText("TypeError");
    expect(errors.some((error) => error.includes(CORS_REFUSAL))).toBe(true);
    expect(
      errors.every(
        (error) =>
          error.includes(CORS_REFUSAL) || error.includes("net::ERR_FAILED"),
      ),
    ).toBe(true);
  } finally {
    await preview.stop();
    listed.close();
    unlisted.close();
    rmSync(projectDir, { recursive: true, force: true });
  }
});
