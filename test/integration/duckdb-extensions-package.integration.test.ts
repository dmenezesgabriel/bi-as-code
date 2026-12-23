import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { dryRunPack, type PackResult } from "../lib/npm-pack.js";
import {
  DUCKDB_EXTENSION_FILES,
  DUCKDB_EXTENSION_REVISION,
  DUCKDB_EXTENSION_VERSION,
} from "../../src/contract/duckdb-extensions.js";

const REPO_ROOT = join(__dirname, "..", "..");
const PACKAGE_DIR = join(REPO_ROOT, "packages", "duckdb-extensions");
const MANIFEST_PATH = join(PACKAGE_DIR, "extensions.json");

/**
 * Measured 2026-12-19 at 1,916,065 B packed / 8,159,700 B unpacked in 9 files
 * by the release method (`npm pack --dry-run --json --ignore-scripts` in the
 * package directory). The payload is fixed — the six pinned binaries — so the
 * budget must not drift: a new file in the package is a decision, not a bump.
 */
const MAX_PACKED_BYTES = 1_925_000;
const MAX_UNPACKED_BYTES = 8_176_000;

function readManifest() {
  return JSON.parse(
    readFileSync(join(PACKAGE_DIR, "package.json"), "utf-8"),
  ) as {
    name: string;
    version: string;
    license?: string;
    private?: boolean;
    dependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    files?: string[];
  };
}

describe("the DuckDB extensions package", () => {
  // One `npm pack` hashes all eight megabytes of pinned binaries; the package
  // is fixed for the run, so every file and size case reads one listing
  // instead of spawning four npm processes that compete for the same cores.
  let packed: PackResult;
  beforeAll(() => {
    packed = dryRunPack(PACKAGE_DIR);
  });

  it("commits the manifest its files are fetched from, equal to the contract", async () => {
    // Arrange
    const manifest = {
      version: DUCKDB_EXTENSION_VERSION,
      revision: DUCKDB_EXTENSION_REVISION,
      files: DUCKDB_EXTENSION_FILES.map(({ path, bytes, sha256 }) => ({
        path,
        bytes,
        sha256,
      })),
    };

    // Act + Assert — the snapshot is the file the fetch script reads; `-u`
    // regenerates it when the pinned extension set changes.
    await expect(`${JSON.stringify(manifest, null, 2)}\n`).toMatchFileSnapshot(
      MANIFEST_PATH,
    );
  });

  it("packs exactly the bytes its manifest pins", () => {
    // Arrange
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf-8")) as {
      files: { path: string; bytes: number; sha256: string }[];
    };
    const paths = packed.files.map((file) => file.path);

    // Act + Assert
    for (const entry of manifest.files) {
      expect(paths).toContain(entry.path);
      const bytes = readFileSync(join(PACKAGE_DIR, entry.path));
      expect(bytes.byteLength, entry.path).toBe(entry.bytes);
      expect(createHash("sha256").update(bytes).digest("hex"), entry.path).toBe(
        entry.sha256,
      );
    }
    expect(paths).not.toContain("extensions.json");
  });

  it("is a published package with no dependencies of its own", () => {
    // Arrange
    const manifest = readManifest();

    // Assert
    expect(manifest.name).toBe("@biac/duckdb-extensions");
    expect(manifest.private).toBeUndefined();
    expect(manifest.license).toBe("MIT");
    expect(manifest.dependencies ?? {}).toEqual({});
    expect(manifest.optionalDependencies ?? {}).toEqual({});
    expect(manifest.peerDependencies ?? {}).toEqual({});
  });

  it("ships every pinned extension file, its notice and nothing from the repository", () => {
    // Arrange
    const paths = packed.files.map((file) => file.path);

    // Assert
    expect(paths).toContain("package.json");
    expect(paths).toContain("NOTICE");
    for (const file of DUCKDB_EXTENSION_FILES) {
      expect(paths).toContain(file.path);
    }
    expect(paths.filter((path) => path.startsWith("test/"))).toEqual([]);
  });

  it("keeps its whole unpacked size to the pinned binaries and the notice", () => {
    // Arrange
    const pinnedBytes = DUCKDB_EXTENSION_FILES.reduce(
      (total, file) => total + file.bytes,
      0,
    );

    // Assert
    expect(packed.unpackedSize).toBeGreaterThanOrEqual(pinnedBytes);
    // README, package.json and NOTICE are the only other files.
    expect(packed.unpackedSize - pinnedBytes).toBeLessThan(16_384);
  });

  it("stays inside its own size budget", () => {
    // Arrange

    // Assert
    expect(packed.size).toBeLessThanOrEqual(MAX_PACKED_BYTES);
    expect(packed.unpackedSize).toBeLessThanOrEqual(MAX_UNPACKED_BYTES);
  });
});
