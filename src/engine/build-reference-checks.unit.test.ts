import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../../test/lib/temp-project.js";
import { assertPageReferencesResolve } from "./build-reference-checks.js";
import { DEFAULT_INTERPRETERS } from "./data-loader-interpreters.js";
import { discoverPages } from "./discover-pages.js";
import { createPagePipelineCounts } from "./page-pipeline-journal.js";
import { scanPageReferences } from "./page-reference-scan.js";

afterEach(() => cleanupProjects());

function projectWith(pages: Record<string, string>): string {
  const root = makeTempProject("biac-reference-checks-");
  for (const [file, content] of Object.entries(pages)) {
    writeProjectFile(root, file, content);
  }
  return root;
}

describe("scanPageReferences", () => {
  it("reads each page once and reports its links and images", async () => {
    const root = projectWith({
      "pages/a.md": "# A\n\n[b](/b)\n\n![i](/data/i.png)\n",
      "pages/b.md": "# B\n\n[a](/a)\n",
    });
    const passed: string[] = [];

    const scan = await scanPageReferences(root, discoverPages(root), () =>
      passed.push("pass"),
    );

    expect(passed).toHaveLength(2);
    expect(scan.map((entry) => entry.file)).toEqual([
      "pages/a.md",
      "pages/b.md",
    ]);
    expect(scan[0]!.references.images).toEqual([
      { src: "/data/i.png", line: 5 },
    ]);
  });
});

describe("assertPageReferencesResolve", () => {
  it("parses each page once for both the link and image checks", async () => {
    const root = projectWith({
      "pages/a.md": "# A\n\n[b](/b)\n",
      "pages/b.md": "# B\n\n![i](/data/i.png)\n",
    });
    writeProjectFile(root, "data/i.png", "png");
    const pages = discoverPages(root);
    const counts = createPagePipelineCounts();

    await assertPageReferencesResolve(
      root,
      DEFAULT_INTERPRETERS,
      pages,
      counts,
    );

    expect(counts.referencePasses).toBe(2);
  });

  it("reports broken links before broken images from the one scan", async () => {
    const root = projectWith({
      "pages/a.md": "# A\n\n[gone](/missing)\n\n![gone](/data/missing.png)\n",
    });

    await expect(
      assertPageReferencesResolve(
        root,
        DEFAULT_INTERPRETERS,
        discoverPages(root),
      ),
    ).rejects.toThrow(/broken internal link[^]*pages\/a\.md:3 → \/missing/);
  });

  it("reports a broken image when every link resolves", async () => {
    const root = projectWith({
      "pages/a.md": "# A\n\n![gone](/data/missing.png)\n",
    });

    await expect(
      assertPageReferencesResolve(
        root,
        DEFAULT_INTERPRETERS,
        discoverPages(root),
      ),
    ).rejects.toThrow(/broken image[^]*pages\/a\.md:3 → \/data\/missing\.png/);
  });
});
