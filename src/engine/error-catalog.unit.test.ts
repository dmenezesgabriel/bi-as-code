import { afterEach, describe, expect, it } from "vitest";
import {
  makeTempProject,
  cleanupProjects,
  writeProjectFiles,
} from "../../test/lib/temp-project.js";
import { errorCatalog } from "./error-catalog.js";
import { projectContext } from "./project-context.js";
import { projectPaths } from "./project-paths.js";

afterEach(() => {
  cleanupProjects();
});

async function errorsFor(
  files: Record<string, string>,
): Promise<Awaited<ReturnType<typeof errorCatalog>>> {
  const root = makeTempProject("biac-errors-");
  writeProjectFiles(root, files);
  return errorCatalog(projectContext(projectPaths(root)));
}

const CLEAN_CONFIG = "biac.config.ts";
const CLEAN_CONFIG_SOURCE = "export default {};\n";

describe("error catalog", () => {
  it("returns an empty list for a clean project", async () => {
    await expect(
      errorsFor({
        [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
        "pages/index.md": "# Home\n\n[weekly](/weekly)\n",
        "pages/weekly.md": "# Weekly\n\n![chart](/data/chart.png)\n",
        "data/chart.png": "png",
      }),
    ).resolves.toEqual([]);
  });

  it("reports a page syntax error with its file, line and column", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "pages/broken.md": "---\ntitle: Broken\n---\n\n# Broken\n\n<Callout\n",
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      file: "pages/broken.md",
      line: 8,
      column: 1,
    });
    expect(errors[0]!.message.length).toBeGreaterThan(0);
  });

  it("reports a config field error at its position", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: 'export default { theme: "blue" };\n',
      "pages/index.md": "# Home\n",
    });

    expect(errors).toEqual([
      {
        file: CLEAN_CONFIG,
        line: 1,
        column: 18,
        message: 'theme: expected "light" | "dark" | "system", got "blue"',
      },
    ]);
  });

  it("reports a malformed translations.yaml once", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "translations.yaml": "en:\n  revenue: [a]\n",
      "pages/index.md": "# Home\n",
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      file: "translations.yaml",
      line: 2,
    });
    expect(errors[0]!.message).toContain("en.revenue must be");
  });

  it("reports a duplicate page route", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "pages/foo.md": "# Foo\n",
      "pages/foo/index.md": "# Foo index\n",
    });

    expect(errors).toEqual([
      {
        file: "pages",
        message:
          'Duplicate page route "/foo" produced by "pages/foo.md" and "pages/foo/index.md"',
      },
    ]);
  });

  it("reports a reserved route", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "pages/data.md": "# Data\n",
    });

    expect(errors).toEqual([
      {
        file: "pages/data.md",
        message:
          'Reserved route "/data" from "pages/data.md" — the build output owns the first segment "data"; move the page out of pages/data/ or rename it',
      },
    ]);
  });

  it("reports a broken internal link with its page line", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "pages/index.md": "# Home\n\n[gone](/gone)\n",
    });

    expect(errors).toEqual([
      {
        file: "pages/index.md",
        line: 3,
        message: 'Broken internal link "/gone": no page serves this route',
      },
    ]);
  });

  it("reports a broken image with its page line", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "pages/index.md": "# Home\n\n![chart](/data/missing.png)\n",
    });

    expect(errors).toEqual([
      {
        file: "pages/index.md",
        line: 3,
        message:
          'Broken image "/data/missing.png": no file at data/missing.png',
      },
    ]);
  });

  it("aggregates defects from independent checks without masking them", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: 'export default { theme: "blue" };\n',
      "translations.yaml": "en:\n  revenue: [a]\n",
      "pages/data.md": "# Data\n\n[gone](/gone)\n",
    });

    expect(errors.map((error) => error.file)).toEqual([
      CLEAN_CONFIG,
      "translations.yaml",
      "pages/data.md",
      "pages/data.md",
    ]);
    expect(
      errors.some((error) => error.message.includes("Reserved route")),
    ).toBe(true);
    expect(
      errors.some((error) => error.message.includes("Broken internal link")),
    ).toBe(true);
  });

  it("orders page, link and image errors by check then file and line", async () => {
    const errors = await errorsFor({
      [CLEAN_CONFIG]: CLEAN_CONFIG_SOURCE,
      "pages/a.md": "# A\n\n<Callout\n",
      "pages/b.md":
        "# B\n\n[one](/gone)\n\n[two](/also-gone)\n\n![x](/data/x.png)\n",
    });

    expect(errors.map(({ file, line }) => ({ file, line }))).toEqual([
      { file: "pages/a.md", line: 4 },
      { file: "pages/b.md", line: 3 },
      { file: "pages/b.md", line: 5 },
      { file: "pages/b.md", line: 7 },
    ]);
  });
});
