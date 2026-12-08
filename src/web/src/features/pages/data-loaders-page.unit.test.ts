// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readDocsFile } from "./docs-page.fixture";

const PAGE = readDocsFile("pages/sql/data-loaders.md");

describe("the Data loaders reference", () => {
  it("shows data/island-summary.csv.js exactly as it is on disk", () => {
    // Arrange
    const source = readDocsFile("data/island-summary.csv.js");

    // Act
    const shown = PAGE.includes(source.trimEnd());

    // Assert — a retyped loader would show a reader a program the page never runs.
    expect(shown).toBe(true);
  });

  it("registers the loader's output, not the loader, in its sql front-matter", () => {
    // Arrange
    const front = PAGE.split("---")[1] ?? "";

    // Act
    const registered = front.includes("data/island-summary.csv");

    // Assert — DuckDB reads the generated file; it never opens program source.
    expect(registered).toBe(true);
    expect(front).not.toContain("island-summary.csv.js");
  });
});
