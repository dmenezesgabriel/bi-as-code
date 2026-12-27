import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  cleanupProjectsExcept,
  makeTempProject,
  writeProjectFiles,
} from "./temp-project.js";

afterEach(cleanupProjects);

describe("writeProjectFiles", () => {
  it("writes every entry under the root, creating parent directories", () => {
    // Arrange
    const root = makeTempProject();

    // Act
    writeProjectFiles(root, {
      "pages/index.md": "# Home\n",
      "data/nested/orders.csv": "id\n1\n",
    });

    // Assert
    expect(readFileSync(join(root, "pages/index.md"), "utf8")).toBe("# Home\n");
    expect(readFileSync(join(root, "data/nested/orders.csv"), "utf8")).toBe(
      "id\n1\n",
    );
  });
});

describe("cleanupProjectsExcept", () => {
  it("keeps the roots listed in keep for the rest of the suite", () => {
    const shared = makeTempProject();
    const perTest = makeTempProject();

    cleanupProjectsExcept(new Set([shared]));

    expect(existsSync(shared)).toBe(true);
    expect(existsSync(perTest)).toBe(false);
  });
});
