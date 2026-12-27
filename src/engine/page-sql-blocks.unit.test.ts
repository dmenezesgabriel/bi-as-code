import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { pageSqlBlocks } from "./page-sql-blocks.js";

const tmpParent = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../node_modules/.tmp",
);
const dirs: string[] = [];

function project(files: Record<string, string>): string {
  mkdirSync(tmpParent, { recursive: true });
  const root = mkdtempSync(join(tmpParent, "biac-sql-blocks-"));
  dirs.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}

afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("pageSqlBlocks", () => {
  it("reads named sql fences and leaves prose-only references out", () => {
    const root = project({
      "pages/a.md":
        "# A\n\nSee `/queries/other`.\n\n```sql orders\nselect * from orders\n```\n\n```sql\nselect 1\n```\n",
      "queries/other.sql": "select * from penguins",
    });

    expect(pageSqlBlocks(root, "pages/a.md")).toEqual([
      { name: "orders", sql: "select * from orders" },
    ]);
  });

  it("follows query files named by data, tokens and nested files", () => {
    const root = project({
      "pages/a.md":
        '```sql totals\nselect * from {{/queries/base}}\n```\n\n<Table data="/queries/nested/top" />\n',
      "queries/base.sql": "select * from orders",
      "queries/nested/top.sql": "select * from {{/queries/base}}",
    });

    const names = pageSqlBlocks(root, "pages/a.md").map((block) => block.name);

    expect(names).toEqual(["totals", "/queries/base", "/queries/nested/top"]);
  });

  it("follows partials and project components that contribute SQL", () => {
    const root = project({
      "pages/a.md":
        '<Partial file="/partials/note.md" />\n\n<Card data="card_q" />\n',
      "partials/note.md": "```sql from_partial\nselect * from notes\n```\n",
      "components/Card.md": "```sql card_q\nselect * from cards\n```\n",
    });

    const names = pageSqlBlocks(root, "pages/a.md").map((block) => block.name);

    expect(names).toEqual(["from_partial", "card_q"]);
  });

  it("returns no blocks for a broken page instead of failing the manifest", () => {
    const root = project({ "pages/a.md": "---\ntitle: [unclosed\n---\n" });

    expect(pageSqlBlocks(root, "pages/a.md")).toEqual([]);
  });

  it("keeps the existing sql fences when a broken tag fails the MDX parse", () => {
    const root = project({
      "pages/a.md":
        "# A\n\n<Callout\n\n```sql orders\nselect * from orders\n```\n",
    });

    expect(
      pageSqlBlocks(root, "pages/a.md").map((block) => block.name),
    ).toEqual(["orders"]);
  });
});
