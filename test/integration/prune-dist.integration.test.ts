import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFiles,
} from "../lib/temp-project.js";

const SCRIPT = join(import.meta.dirname, "../../scripts/prune-dist.mjs");

afterEach(cleanupProjects);

/** A project root holding exactly `files`, pruned once by the real script. */
function pruned(files: Record<string, string>): string {
  const root = makeTempProject("biac-dist-");
  writeProjectFiles(root, files);
  const run = spawnSync(process.execPath, [SCRIPT, "--root", root], {
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
  return root;
}

describe("the emitted-output pruner", () => {
  it("removes a renamed module's output and source map", () => {
    const root = pruned({
      "src/engine/kept.ts": "",
      "dist/engine/kept.js": "",
      "dist/engine/kept.js.map": "",
      "dist/engine/renamed.js": "",
      "dist/engine/renamed.js.map": "",
    });

    expect(existsSync(join(root, "dist/engine/kept.js"))).toBe(true);
    expect(existsSync(join(root, "dist/engine/renamed.js"))).toBe(false);
    expect(existsSync(join(root, "dist/engine/renamed.js.map"))).toBe(false);
  });

  it("keeps an output whose source is a .tsx file", () => {
    const root = pruned({
      "src/engine/view.tsx": "",
      "dist/engine/view.js": "",
    });

    expect(existsSync(join(root, "dist/engine/view.js"))).toBe(true);
  });

  it("removes a deleted module's declaration files too", () => {
    const root = pruned({
      "dist/engine/gone.d.ts": "",
      "dist/engine/gone.d.ts.map": "",
    });

    expect(existsSync(join(root, "dist/engine/gone.d.ts"))).toBe(false);
    expect(existsSync(join(root, "dist/engine/gone.d.ts.map"))).toBe(false);
  });

  it("leaves another tool's output under dist untouched", () => {
    const root = pruned({
      "dist/web/assets/index.js": "",
      "dist/storybook/index.html": "",
    });

    expect(existsSync(join(root, "dist/web/assets/index.js"))).toBe(true);
    expect(existsSync(join(root, "dist/storybook/index.html"))).toBe(true);
  });

  it("leaves a file it did not emit in an emitted directory alone", () => {
    const root = pruned({ "dist/engine/notes.txt": "" });

    expect(existsSync(join(root, "dist/engine/notes.txt"))).toBe(true);
  });
});
