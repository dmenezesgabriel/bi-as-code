import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

interface PackageManifest {
  version: string;
  bin?: Record<string, string>;
}

interface WorkspaceConfig {
  patchedDependencies?: Record<string, string>;
}

function readManifest(path: string): PackageManifest {
  return JSON.parse(readFileSync(path, "utf8")) as PackageManifest;
}

function arrow2csvBin(): { packageDir: string; target: string } {
  const packageDir = join(REPO_ROOT, "node_modules/apache-arrow");
  const manifest = readManifest(join(packageDir, "package.json"));
  const target = manifest.bin?.arrow2csv;
  if (!target) {
    throw new Error(
      `apache-arrow@${manifest.version} declares no arrow2csv bin; expected a bin map entry`,
    );
  }
  return { packageDir, target };
}

function arrowPatchPath(): string {
  const workspace = parse(
    readFileSync(join(REPO_ROOT, "pnpm-workspace.yaml"), "utf8"),
  ) as WorkspaceConfig;
  const patchPath = workspace.patchedDependencies?.["apache-arrow@17.0.0"];
  if (!patchPath) {
    throw new Error(
      'pnpm-workspace.yaml patchedDependencies has no "apache-arrow@17.0.0" entry; expected a patch path under patches/',
    );
  }
  return patchPath;
}

describe("workspace dependency patches", () => {
  it("installs apache-arrow with an existing arrow2csv bin target", () => {
    // Arrange
    const { packageDir, target } = arrow2csvBin();
    const binPath = join(packageDir, target);

    // Assert
    expect(
      existsSync(binPath),
      `${target} is missing under ${packageDir}`,
    ).toBe(true);
    expect(statSync(binPath).isFile()).toBe(true);
  });

  it("patches apache-arrow@17.0.0 to a patch file that exists", () => {
    // Arrange
    const patchPath = arrowPatchPath();

    // Assert
    expect(existsSync(join(REPO_ROOT, patchPath))).toBe(true);
  });
});
