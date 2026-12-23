import { describe, expect, it } from "vitest";
import {
  isComponentFile,
  isDataFile,
  isInsidePages,
  isPageFile,
  isPartialFile,
  pageFileOf,
  projectPaths,
} from "./project-paths.js";

const paths = projectPaths("/site");

describe("projectPaths", () => {
  it("derives every project path from the root", () => {
    expect(paths.root).toBe("/site");
    expect(paths.pagesDir).toBe("/site/pages");
    expect(paths.dataDir).toBe("/site/data");
    expect(paths.partialsDir).toBe("/site/partials");
    expect(paths.componentsDir).toBe("/site/components");
    expect(paths.configFile).toBe("/site/biac.config.ts");
    expect(paths.translationsFile).toBe("/site/translations.yaml");
  });
});

describe("isPageFile", () => {
  it.each([
    ["/site/pages/index.md", true],
    ["/site/pages/deep/notes.mdx", true],
    ["/site/pages/index.md?import", true],
    ["/site/pages/index.md?t=1&v=2", true],
    ["/site/pages/index.md?raw", false],
    ["/site/pages/index.txt", false],
    ["/site/pages-extra/index.md", false],
    ["/site/other/index.md", false],
    ["/site/pages", false],
  ])("answers %s with %s", (id, expected) => {
    expect(isPageFile(id, paths)).toBe(expected);
  });
});

describe("isPartialFile", () => {
  it.each([
    ["/site/partials/note.md", true],
    ["/site/partials/deep/footer.mdx", true],
    ["/site/partials/note.txt", false],
    ["/site/partials-extra/note.md", false],
    ["/site/pages/note.md", false],
    ["/site/partials", false],
  ])("answers %s with %s", (file, expected) => {
    expect(isPartialFile(file, paths)).toBe(expected);
  });
});

describe("isComponentFile", () => {
  it.each([
    ["/site/components/KpiCard.md", true],
    ["/site/components/KpiCard.mdx", true],
    ["/site/components/deep/KpiCard.md", true],
    ["/site/components/KpiCard.txt", false],
    ["/site/components-extra/KpiCard.md", false],
    ["/site/partials/KpiCard.md", false],
    ["/site/components", false],
  ])("answers %s with %s", (file, expected) => {
    expect(isComponentFile(file, paths)).toBe(expected);
  });
});

describe("pageFileOf", () => {
  it.each([
    ["/site/pages/index.md", "pages/index.md"],
    ["/site/pages/deep/notes.mdx", "pages/deep/notes.mdx"],
    ["/site/pages/deep/notes.md?import", "pages/deep/notes.md"],
  ])("names %s as %s", (id, expected) => {
    expect(pageFileOf(id, paths)).toBe(expected);
  });
});

describe("isInsidePages", () => {
  it.each([
    ["/site/pages/index.md", true],
    ["/site/pages/deep/notes.mdx", true],
    ["/site/pages-extra/index.md", false],
    ["/site/other/index.md", false],
    ["/site/pages", false],
  ])("answers %s with %s", (file, expected) => {
    expect(isInsidePages(file, paths)).toBe(expected);
  });
});

describe("isDataFile", () => {
  it.each([
    ["/site/data/orders.csv", true],
    ["/site/data/deep/orders.csv", true],
    ["/site/data-extra/orders.csv", false],
    ["/site/other/orders.csv", false],
    ["/site/data", false],
  ])("answers %s with %s", (file, expected) => {
    expect(isDataFile(file, paths)).toBe(expected);
  });
});
