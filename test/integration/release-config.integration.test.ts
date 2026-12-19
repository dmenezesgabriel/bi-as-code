import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

interface ReleasePleaseConfig {
  readonly packages: Record<string, Record<string, unknown>>;
}

interface PackageManifest {
  readonly version: string;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf-8")) as T;
}

/** Every path release-please must track: `.` plus each workspace package dir. */
function workspacePaths(): string[] {
  const paths = ["."];
  for (const name of readdirSync(join(REPO_ROOT, "packages"))) {
    if (statSync(join(REPO_ROOT, "packages", name, "package.json")).isFile()) {
      paths.push(`packages/${name}`);
    }
  }
  return paths.sort();
}

function manifest(): Record<string, string> {
  return readJson(join(REPO_ROOT, ".release-please-manifest.json"));
}

function releaseConfig(): ReleasePleaseConfig {
  return readJson(join(REPO_ROOT, "release-please-config.json"));
}

describe("release-please configuration", () => {
  it("tracks every workspace package, so none ships untagged", () => {
    // Arrange
    const config = releaseConfig();
    const expected = workspacePaths();

    // Assert
    expect(Object.keys(config.packages).sort()).toEqual(expected);
    expect(Object.keys(manifest()).sort()).toEqual(expected);
  });

  it("records each package's current version in the manifest", () => {
    // Arrange
    const versions = manifest();

    // Assert
    for (const path of workspacePaths()) {
      const manifestVersion = readJson<PackageManifest>(
        join(REPO_ROOT, path, "package.json"),
      ).version;
      expect(versions[path], path).toBe(manifestVersion);
    }
  });

  it("gives every package below the root a component and its own tag", () => {
    // Arrange
    const config = releaseConfig();

    // Assert
    for (const path of workspacePaths().filter((path) => path !== ".")) {
      expect(config.packages[path]?.component, path).toBe(
        path.split("/").at(-1),
      );
      expect(config.packages[path]?.["include-component-in-tag"], path).toBe(
        true,
      );
    }
  });

  it("publishes each released package behind its own paths_released guard", () => {
    // Arrange
    const workflow = readFileSync(
      join(REPO_ROOT, ".github/workflows/release.yml"),
      "utf-8",
    );

    // Assert
    expect(workflow).toContain("paths_released");
    expect(workflow).toContain("working-directory: packages/duckdb-extensions");
    expect(workflow).toContain("environment: npm");
  });
});
