import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { diskPartialFiles } from "./disk-partial-files.js";

let root: string | undefined;

function project(files: Record<string, string>): string {
  root = mkdtempSync(join(tmpdir(), "biac-partials-"));
  for (const [name, body] of Object.entries(files)) {
    const file = join(root, "partials", name);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, body);
  }
  return root;
}

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

describe("the project's partials/ directory", () => {
  it("reads a fragment by its path under the directory", async () => {
    const partials = diskPartialFiles(project({ "note.md": "Note." }));

    expect(await partials.read("note.md")).toBe("Note.");
  });

  it("reads a fragment in a subdirectory", async () => {
    const partials = diskPartialFiles(
      project({ "sections/footer.mdx": "Footer." }),
    );

    expect(await partials.read("sections/footer.mdx")).toBe("Footer.");
  });

  it("resolves a name that climbs out of the directory as missing", async () => {
    const partials = diskPartialFiles(project({ "note.md": "Note." }));

    expect(await partials.read("../pages/index.md")).toBeUndefined();
  });

  it("lists every markdown file, from the project root", async () => {
    const partials = diskPartialFiles(
      project({ "note.md": "Note.", "sections/footer.mdx": "Footer." }),
    );

    expect((await partials.list()).sort()).toEqual([
      "note.md",
      "sections/footer.mdx",
    ]);
  });

  it("lists nothing when the project has no partials/ directory", async () => {
    const empty = mkdtempSync(join(tmpdir(), "biac-partials-empty-"));
    try {
      expect(await diskPartialFiles(empty).list()).toEqual([]);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
