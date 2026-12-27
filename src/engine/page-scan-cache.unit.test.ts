import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../../test/lib/temp-project.js";
import { createPageDiscoveryCache, discoverPages } from "./discover-pages.js";
import { createPageSqlBlocksCache, pageSqlBlocks } from "./page-sql-blocks.js";

afterEach(() => {
  cleanupProjects();
});

const FAKE_ENTRY = (relative: string) => ({
  route: `/${relative}`,
  file: `pages/${relative}`,
  isIndex: false,
});

describe("page discovery cache", () => {
  it("reads only a changed page's front-matter on the next discovery", () => {
    // Arrange
    const root = makeTempProject("biac-page-scan-cache-");
    writeProjectFile(root, "pages/a.md", "# A\n");
    writeProjectFile(root, "pages/b.md", "# B\n");
    const reads: string[] = [];
    const cache = createPageDiscoveryCache((_absolute, relative) => {
      reads.push(relative);
      return FAKE_ENTRY(relative);
    });
    const first = discoverPages(root, cache);

    // Act
    const second = discoverPages(root, cache);
    writeFileSync(join(root, "pages/a.md"), "# A edited\n");
    const third = discoverPages(root, cache);

    // Assert
    expect(second).toEqual(first);
    expect(third.map((entry) => entry.file)).toEqual([
      "pages/a.md",
      "pages/b.md",
    ]);
    expect(reads.sort()).toEqual(["a.md", "a.md", "b.md"]);
  });

  it("drops a deleted page and reads it again when recreated", () => {
    // Arrange
    const root = makeTempProject("biac-page-scan-cache-");
    writeProjectFile(root, "pages/a.md", "# A\n");
    writeProjectFile(root, "pages/b.md", "# B\n");
    const reads: string[] = [];
    const cache = createPageDiscoveryCache((_absolute, relative) => {
      reads.push(relative);
      return FAKE_ENTRY(relative);
    });
    discoverPages(root, cache);

    // Act
    unlinkSync(join(root, "pages/b.md"));
    const afterDelete = discoverPages(root, cache);
    writeFileSync(join(root, "pages/b.md"), "# B again\n");
    discoverPages(root, cache);

    // Assert
    expect(afterDelete.map((entry) => entry.file)).toEqual(["pages/a.md"]);
    expect(reads.filter((file) => file === "b.md")).toHaveLength(2);
  });
});

describe("page SQL blocks cache", () => {
  it("reuses a page's blocks until that page changes", () => {
    // Arrange
    const root = makeTempProject("biac-page-scan-cache-");
    writeProjectFile(
      root,
      "pages/a.md",
      "# A\n\n```sql orders\nselect * from orders\n```\n",
    );
    const cache = createPageSqlBlocksCache();

    // Act
    const first = pageSqlBlocks(root, "pages/a.md", cache);
    const unchanged = pageSqlBlocks(root, "pages/a.md", cache);
    writeFileSync(
      join(root, "pages/a.md"),
      "# A\n\n```sql orders\nselect * from customers\n```\n",
    );
    const changed = pageSqlBlocks(root, "pages/a.md", cache);

    // Assert
    expect(unchanged).toBe(first);
    expect(changed).not.toBe(first);
    expect(changed).toEqual([
      { name: "orders", sql: "select * from customers" },
    ]);
  });

  it("recomputes a page whose partial, query or component changed", () => {
    // Arrange
    const root = makeTempProject("biac-page-scan-cache-");
    writeProjectFile(
      root,
      "pages/a.md",
      '<Partial file="/partials/note.md" />\n<Card data="/queries/card" />\n',
    );
    writeProjectFile(
      root,
      "partials/note.md",
      "```sql note\nselect * from notes\n```\n",
    );
    writeProjectFile(root, "queries/card.sql", "select * from cards\n");
    writeProjectFile(
      root,
      "components/Card.md",
      "```sql card\nselect * from old_cards\n```\n",
    );
    const cache = createPageSqlBlocksCache();
    const first = pageSqlBlocks(root, "pages/a.md", cache);

    // Act
    writeFileSync(
      join(root, "partials/note.md"),
      "```sql note\nselect * from other_notes\n```\n",
    );
    const afterPartial = pageSqlBlocks(root, "pages/a.md", cache);
    writeFileSync(join(root, "queries/card.sql"), "select * from new_cards\n");
    const afterQuery = pageSqlBlocks(root, "pages/a.md", cache);
    writeFileSync(
      join(root, "components/Card.md"),
      "```sql card\nselect * from new_cards2\n```\n",
    );
    const afterComponent = pageSqlBlocks(root, "pages/a.md", cache);

    // Assert
    expect(afterPartial).not.toBe(first);
    expect(afterPartial[0]).toEqual({
      name: "note",
      sql: "select * from other_notes",
    });
    expect(afterQuery).not.toBe(afterPartial);
    expect(afterQuery.some((block) => block.sql.includes("new_cards"))).toBe(
      true,
    );
    expect(
      afterComponent.some((block) => block.sql.includes("new_cards2")),
    ).toBe(true);
  });

  it("invalidates when a component matching a page's tag is added", () => {
    // Arrange
    const root = makeTempProject("biac-page-scan-cache-");
    writeProjectFile(root, "pages/a.md", '<Card data="card"/>\n');
    const cache = createPageSqlBlocksCache();
    const before = pageSqlBlocks(root, "pages/a.md", cache);

    // Act
    mkdirSync(join(root, "components"), { recursive: true });
    writeFileSync(
      join(root, "components/Card.md"),
      "```sql card\nselect * from cards\n```\n",
    );
    const after = pageSqlBlocks(root, "pages/a.md", cache);

    // Assert
    expect(before).toEqual([]);
    expect(after.map((block) => block.name)).toEqual(["card"]);
  });
});
