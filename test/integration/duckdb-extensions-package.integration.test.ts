import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DUCKDB_EXTENSION_FILES } from "../../src/contract/duckdb-extensions.js";

const REPO_ROOT = join(__dirname, "..", "..");
const PACKAGE_DIR = join(REPO_ROOT, "packages", "duckdb-extensions");

/**
 * Measured 2026-12-19 at 1,916,065 B packed / 8,159,700 B unpacked in 9 files
 * by the release method (`npm pack --dry-run --json --ignore-scripts` in the
 * package directory). The payload is fixed — the six pinned binaries — so the
 * budget must not drift: a new file in the package is a decision, not a bump.
 */
const MAX_PACKED_BYTES = 1_925_000;
const MAX_UNPACKED_BYTES = 8_176_000;

interface PackResult {
  readonly name: string;
  readonly version: string;
  readonly size: number;
  readonly unpackedSize: number;
  readonly files: { readonly path: string }[];
}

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

/** What `npm publish` would upload from the package directory. */
function dryRunPack(): PackResult {
  const run = spawnSync(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- the pack listing is what `npm publish` uploads, so it must come from whichever `npm` the caller has on PATH
    "npm",
    ["pack", "--dry-run", "--json", "--ignore-scripts"],
    { cwd: PACKAGE_DIR, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (run.status !== 0) {
    throw new Error(`npm pack --dry-run failed (${run.status}): ${run.stderr}`);
  }
  return (JSON.parse(run.stdout) as PackResult[])[0]!;
}

describe("the DuckDB extensions package", () => {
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
    const packed = dryRunPack();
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
    const packed = dryRunPack();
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
    const packed = dryRunPack();

    // Assert
    expect(packed.size).toBeLessThanOrEqual(MAX_PACKED_BYTES);
    expect(packed.unpackedSize).toBeLessThanOrEqual(MAX_UNPACKED_BYTES);
  });
});
