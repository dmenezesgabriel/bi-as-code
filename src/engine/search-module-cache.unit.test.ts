import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createSearchDocumentsCache,
  projectSearchDocuments,
} from "./search-module.js";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function makeProject(pages: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "biac-search-cache-"));
  roots.push(root);
  mkdirSync(join(root, "pages"), { recursive: true });
  for (const [file, content] of Object.entries(pages)) {
    writeFileSync(join(root, "pages", file), content);
  }
  return root;
}

describe("search documents cache", () => {
  it("parses each page's prose once across calls and only the edited page after a save", () => {
    // Arrange
    const root = makeProject({ "a.md": "# A\n", "b.md": "# B\n" });
    const parsed: string[] = [];
    const cache = createSearchDocumentsCache((body) => {
      parsed.push(body.trim());
      return [body.trim()];
    });
    const first = projectSearchDocuments(root, undefined, cache);

    // Act
    const second = projectSearchDocuments(root, undefined, cache);
    writeFileSync(join(root, "pages", "a.md"), "# A2\n");
    const third = projectSearchDocuments(root, undefined, cache);

    // Assert
    expect(second).toEqual(first);
    expect(parsed).toEqual(["# A", "# B", "# A2"]);
    expect(third.byLanguage[""]?.map((doc) => doc.id)).toEqual(["/a", "/b"]);
    expect(third.byLanguage[""]?.[0]?.text).toBe("# A2");
  });

  it("drops a deleted page from the cache and the documents", () => {
    // Arrange
    const root = makeProject({ "a.md": "# A\n", "b.md": "# B\n" });
    let parses = 0;
    const cache = createSearchDocumentsCache((body) => {
      parses++;
      return [body.trim()];
    });
    projectSearchDocuments(root, undefined, cache);

    // Act
    unlinkSync(join(root, "pages", "b.md"));
    const afterDelete = projectSearchDocuments(root, undefined, cache);

    // Assert
    expect(afterDelete.byLanguage[""]?.map((doc) => doc.id)).toEqual(["/a"]);
    expect(parses).toBe(2);
  });
});
