import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFiles,
} from "../lib/temp-project.js";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../scripts/check-tracked-file-sizes.mjs",
);
const REPOSITORY_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const LIMIT_BYTES = 524_288;

afterEach(cleanupProjects);

/** A git repository whose index holds `files` — the state the guard reads. */
function trackedRepository(files: Record<string, Buffer | string>): string {
  const root = makeTempProject("biac-tracked-");
  writeProjectFiles(root, files);
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- the fixture must be a repository the real `git` on PATH reads, exactly as the guard reads it
  execFileSync("git", ["init", "-q"], { cwd: root });
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- same: the index the guard reads is the one this `git` writes
  execFileSync("git", ["add", "-A"], { cwd: root });
  return root;
}

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function check(root: string): Run {
  const run = spawnSync(process.execPath, [SCRIPT, "--root", root], {
    encoding: "utf8",
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

describe("the tracked-file guard", () => {
  it("passes a repository whose tracked files are small and text", () => {
    // Arrange
    const root = trackedRepository({ "README.md": "# small\n" });

    // Act
    const run = check(root);

    // Assert
    expect(run.stderr).toBe("");
    expect(run.stdout).toBe("");
    expect(run.status).toBe(0);
  });

  it("fails on a tracked binary, naming the file, its size and what to do", () => {
    // Arrange
    const bytes = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    const root = trackedRepository({ "packages/ext/parquet.wasm": bytes });

    // Act
    const run = check(root);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      `packages/ext/parquet.wasm (${bytes.byteLength} B)`,
    );
    expect(run.stderr).toContain("fetch or generate it at build time");
  });

  it("fails on a tracked file over the limit, naming it, its size and the limit", () => {
    // Arrange
    const root = trackedRepository({
      "data/big.csv": Buffer.alloc(LIMIT_BYTES + 1, "x"),
    });

    // Act
    const run = check(root);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(`data/big.csv (${LIMIT_BYTES + 1} B)`);
    expect(run.stderr).toContain(`${LIMIT_BYTES} B limit`);
  });

  it("passes a deliberate fixture over the limit", () => {
    // Arrange
    const root = trackedRepository({
      "data/flights.parquet": Buffer.alloc(LIMIT_BYTES * 2, 0),
    });

    // Act
    const run = check(root);

    // Assert
    expect(run.status).toBe(0);
  });

  it("passes this repository, which tracks no binary and no oversized file", () => {
    // Act
    const run = check(REPOSITORY_ROOT);

    // Assert
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
  });
});
