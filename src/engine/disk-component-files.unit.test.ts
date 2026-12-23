import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFiles,
} from "../../test/lib/temp-project.js";
import { diskComponentFiles } from "./disk-component-files.js";

/** A project holding `files`, keyed by project-relative path. */
function project(files: Record<string, string>): string {
  const root = makeTempProject("biac-components-");
  writeProjectFiles(root, files);
  return root;
}

afterEach(cleanupProjects);

describe("the project's components/ directory", () => {
  it("reads a component by its path under the directory", async () => {
    const components = diskComponentFiles(
      project({ "components/KpiCard.md": "---\n" }),
    );

    expect(await components.read("KpiCard.md")).toBe("---\n");
  });

  it("reads a component in a subdirectory", async () => {
    const components = diskComponentFiles(
      project({ "components/deep/KpiCard.mdx": "---\n" }),
    );

    expect(await components.read("deep/KpiCard.mdx")).toBe("---\n");
  });

  it("resolves a name that climbs out of the directory as missing", async () => {
    const components = diskComponentFiles(
      project({ "components/KpiCard.md": "---\n", "pages/index.md": "# Hi\n" }),
    );

    expect(await components.read("../pages/index.md")).toBeUndefined();
  });

  it("lists every markdown file under the directory", async () => {
    const components = diskComponentFiles(
      project({
        "components/KpiCard.md": "a",
        "components/deep/Revenue.mdx": "b",
        "components/notes.txt": "c",
      }),
    );

    expect(await components.list()).toEqual(["KpiCard.md", "deep/Revenue.mdx"]);
  });

  it("lists nothing when the project has no components/ directory", async () => {
    expect(await diskComponentFiles(project({})).list()).toEqual([]);
  });

  it("lists nothing for a project root that does not exist", async () => {
    const absent = mkdtempSync(join(tmpdir(), "biac-components-absent-"));
    try {
      expect(await diskComponentFiles(join(absent, "gone")).list()).toEqual([]);
    } finally {
      rmSync(absent, { recursive: true, force: true });
    }
  });
});
