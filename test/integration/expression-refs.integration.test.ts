import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { NO_BRAND } from "../../src/engine/brand-config.js";
import { compilePage } from "../../src/engine/compile-page.js";
import { diskQueryFiles } from "../../src/engine/disk-query-files.js";
import { queryFilesRead } from "../../src/engine/query-files.js";
import type { CompiledPage } from "../../src/engine/types.js";

/**
 * The example project's `pages/expression-refs.md`, compiled the way
 * `bin/biac dev` compiles it: the same page, the same `queries/` directory on
 * disk. The page module is the artifact the app loads, so what it carries is
 * what the widget receives.
 */

const ROOT = process.cwd();

async function demoPage(): Promise<CompiledPage> {
  const markdown = await readFile(`${ROOT}/pages/expression-refs.md`, "utf8");
  return compilePage(
    markdown,
    "pages/expression-refs.md",
    {},
    NO_BRAND,
    diskQueryFiles(ROOT),
  );
}

describe("a page naming its queries with expressions", () => {
  it("emits the string forms a widget reads, not the expressions", async () => {
    const page = await demoPage();

    expect(page.code).toContain('data: "region_totals"');
    expect(page.code).toContain('data: "/queries/region_orders"');
    expect(page.code).not.toMatch(/data: [a-z_]/i);
  });

  it("ships the file the expression named, once", async () => {
    const files = queryFilesRead((await demoPage()).sqlBlocks);

    expect(files).toEqual(["queries/region_orders.sql"]);
  });

  it("keeps the page's own fence beside the file it read", async () => {
    const page = await demoPage();

    expect(page.sqlBlocks.map((block) => block.name)).toEqual([
      "region_totals",
      "/queries/region_orders",
    ]);
  });
});
