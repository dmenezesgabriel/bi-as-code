import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFiles,
} from "../../test/lib/temp-project.js";
import { listFilesUnder } from "./disk-files.js";

afterEach(() => {
  cleanupProjects();
});

describe("listFilesUnder", () => {
  it("lists every file as a sorted posix path relative to the directory", async () => {
    const root = makeTempProject("biac-disk-files-");
    writeProjectFiles(root, {
      "data/b.csv": "b\n",
      "data/a/z.json": "{}\n",
      "data/a.txt": "a\n",
    });

    await expect(listFilesUnder(`${root}/data`)).resolves.toEqual([
      "a.txt",
      "a/z.json",
      "b.csv",
    ]);
  });

  it("lists nothing when the directory does not exist", async () => {
    const root = makeTempProject("biac-disk-files-");

    await expect(listFilesUnder(`${root}/missing`)).resolves.toEqual([]);
  });
});
