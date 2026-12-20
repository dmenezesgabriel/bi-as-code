import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

interface ReleasePleaseConfig {
  readonly packages: Record<string, Record<string, unknown>>;
  readonly ["separate-pull-requests"]?: boolean;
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

  it("opens one release pull request per package", () => {
    // A combined release PR whose body holds one entry for a package with no
    // component is never tagged: release-please 17.6.0's `buildRelease` then
    // compares the head branch's component to the configured one, and the
    // combined branch carries none. Release run 50603905298 merged PR #89,
    // logged "PR component: undefined does not match configured component:
    // cli", and every later run then aborted with "There are untagged, merged
    // release PRs outstanding - aborting".
    // Arrange
    const config = releaseConfig();

    // Assert
    expect(config["separate-pull-requests"]).toBe(true);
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

  it("keeps the outputs a per-package release run still sets", () => {
    // Separate release PRs release one package per merged PR: the run still
    // reports `releases_created` and `paths_released`, and `tag_name` is set
    // for the root package only (release-please prefixes every other path's
    // outputs with that path).
    // Arrange
    const workflow = readFileSync(
      join(REPO_ROOT, ".github/workflows/release.yml"),
      "utf-8",
    );

    // Assert
    expect(workflow).toContain(
      "releases_created: ${{ steps.release.outputs.releases_created }}",
    );
    expect(workflow).toContain(
      "paths_released: ${{ steps.release.outputs.paths_released }}",
    );
    expect(workflow).toContain(
      "tag_name: ${{ steps.release.outputs.tag_name }}",
    );
  });
});
