import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NO_BRAND } from "./brand-config.js";
import { readBrand } from "./brand-config.js";
import { shellCacheKey, templateShellHtml } from "./shell-build.js";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function shellFixture(): string {
  const root = mkdtempSync(join(tmpdir(), "biac-shell-"));
  roots.push(root);
  mkdirSync(join(root, "src", "web", "src"), { recursive: true });
  mkdirSync(join(root, "src", "contract"), { recursive: true });
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ version: "0.0.0", dependencies: { vite: "8.3.7" } }),
  );
  writeFileSync(
    join(root, "src", "web", "vite.config.ts"),
    "export default {};",
  );
  writeFileSync(join(root, "src", "web", "src", "main.ts"), "export {};");
  writeFileSync(join(root, "src", "contract", "wire.ts"), "export type A = 1;");
  return root;
}

describe("shellCacheKey", () => {
  it("changes with the base path, the extension flag, and SPA source bytes", async () => {
    const root = shellFixture();
    const webConfig = join(root, "src", "web", "vite.config.ts");
    const base = { webConfig, base: "/", bundledExtensions: true };

    const initial = await shellCacheKey(base);
    expect(await shellCacheKey(base)).toBe(initial);

    writeFileSync(
      join(root, "src", "web", "src", "main.ts"),
      "export const x = 1;",
    );
    const edited = await shellCacheKey(base);
    expect(edited).not.toBe(initial);

    const differentBase = await shellCacheKey({ ...base, base: "/docs/" });
    expect(differentBase).not.toBe(edited);

    const differentExtensions = await shellCacheKey({
      ...base,
      bundledExtensions: false,
    });
    expect(differentExtensions).not.toBe(edited);
  });
});

describe("templateShellHtml", () => {
  const shell =
    '<!doctype html><html><head></head><body><div id="root"></div></body></html>';

  it("injects the theme default ahead of the pre-paint script and adds no brand style when empty", () => {
    const html = templateShellHtml(shell, { theme: "dark", brand: NO_BRAND });

    expect(html).toContain(
      '<head>\n    <script>globalThis.__BIAC_THEME__="dark";</script>',
    );
    expect(html).not.toContain("<style>");
  });

  it("injects the brand stylesheet as the first body child", () => {
    const brand = readBrand({ brand: { fonts: { body: "sans-serif" } } });
    const html = templateShellHtml(shell, { theme: "system", brand });

    expect(html).toContain(`<body>\n    <style>:root {`);
    expect(html).toContain("--body-font");
    expect(html.indexOf("<style>")).toBeLessThan(
      html.indexOf('<div id="root">'),
    );
  });
});
