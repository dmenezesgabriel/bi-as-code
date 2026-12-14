import { describe, expect, it } from "vitest";
import { partialFilePath, partialReference } from "./partial-reference.js";

describe("a partial reference", () => {
  it("accepts a markdown file under partials/ and yields its path under the directory", () => {
    expect(partialReference("/partials/footer.md")).toEqual({
      ok: true,
      reference: { name: "footer.md" },
    });
  });

  it("accepts a fragment in a subdirectory, with either markdown extension", () => {
    expect(partialReference("/partials/sections/footer.mdx")).toEqual({
      ok: true,
      reference: { name: "sections/footer.mdx" },
    });
  });

  it("rejects a reference that does not start at the project root", () => {
    const read = partialReference("footer.md");

    expect(read.ok).toBe(false);
    expect(failure(read)).toContain('file="footer.md"');
    expect(failure(read)).toContain('expected file="/partials/<name>.md"');
  });

  it("rejects a reference under another directory", () => {
    const read = partialReference("/pages/footer.md");

    expect(failure(read)).toContain('file="/pages/footer.md"');
  });

  it("rejects a name with no path under partials/", () => {
    expect(failure(partialReference("/partials/"))).toContain(
      'file="/partials/"',
    );
  });

  it("rejects a file that is not markdown", () => {
    const read = partialReference("/partials/footer.txt");

    expect(failure(read)).toContain('file="/partials/footer.txt"');
    expect(failure(read)).toContain(".md or .mdx");
  });

  it("rejects a path that climbs out of partials/", () => {
    const read = partialReference("/partials/../pages/a.md");

    expect(failure(read)).toContain("/partials/../pages/a.md");
    expect(failure(read)).toContain("climbs out of /partials/");
  });

  it("rejects an empty path segment", () => {
    expect(failure(partialReference("/partials//footer.md"))).toContain(
      "empty path segment",
    );
  });

  it("rejects a segment of a single dot", () => {
    expect(failure(partialReference("/partials/./footer.md"))).toContain(
      "resolves through a . segment",
    );
  });
});

describe("the project-root path of a partial", () => {
  it("prefixes the name with partials/", () => {
    expect(partialFilePath("sections/footer.md")).toBe(
      "partials/sections/footer.md",
    );
  });
});

function failure(read: ReturnType<typeof partialReference>): string {
  if (read.ok) throw new Error(`expected a rejected reference`);
  return read.error;
}
