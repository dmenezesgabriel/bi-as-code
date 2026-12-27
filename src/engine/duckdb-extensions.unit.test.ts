import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DUCKDB_EXTENSION_FILES,
  DUCKDB_EXTENSION_REVISION,
  duckdbExtensionRepositoryPath,
  extensionManifestDigestInput,
} from "../contract/duckdb-extensions.js";
import {
  copyDuckDBExtensions,
  copyVerifiedDuckDBExtensions,
  duckdbExtensionSourceDir,
  resolveDuckDBExtensionSourceDir,
  verifyDuckDBExtensionBytes,
  verifyDuckDBExtensionFiles,
} from "./duckdb-extensions.js";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "biac-extensions-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("DuckDB extension manifest", () => {
  it("pins the revision to the manifest digest", () => {
    const digest = createHash("sha256")
      .update(extensionManifestDigestInput())
      .digest("hex");

    expect(DUCKDB_EXTENSION_REVISION).toBe(digest.slice(0, 8));
  });

  it("keeps the repository path under one revision directory", () => {
    expect(duckdbExtensionRepositoryPath()).toBe(
      `_duckdb/${DUCKDB_EXTENSION_REVISION}`,
    );
  });
});

describe("verifyDuckDBExtensionFiles", () => {
  it("accepts the pinned files shipped with the package", () => {
    expect(() => verifyDuckDBExtensionFiles()).not.toThrow();
  });

  it("names a missing extension, the expected bytes and hash, and the fetch command", () => {
    const source = tempDir();
    const first = DUCKDB_EXTENSION_FILES[0]!;

    expect(() => verifyDuckDBExtensionFiles(source)).toThrow(
      `${first.path} (expected ${first.bytes} bytes, sha256 ${first.sha256})`,
    );
    expect(() => verifyDuckDBExtensionFiles(source)).toThrow(
      "node scripts/fetch-duckdb-extensions.mjs",
    );
  });

  it("names a file whose bytes do not match the pinned manifest", () => {
    const source = tempDir();
    const first = DUCKDB_EXTENSION_FILES[0]!;
    const target = join(source, first.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, "not the extension");

    expect(() => verifyDuckDBExtensionFiles(source)).toThrow(
      `DuckDB extension ${target}`,
    );
  });
});

describe("copyDuckDBExtensions", () => {
  it("writes every pinned file under _duckdb/<revision>/ in the build", async () => {
    const out = tempDir();

    await copyDuckDBExtensions(out);

    for (const file of DUCKDB_EXTENSION_FILES) {
      const path = join(out, duckdbExtensionRepositoryPath(), file.path);
      const bytes = readFileSync(path);
      expect(bytes.byteLength).toBe(file.bytes);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(
        file.sha256,
      );
    }
  });

  it("copies an already-verified tree without re-hashing it", async () => {
    const out = tempDir();

    await copyVerifiedDuckDBExtensions(out, duckdbExtensionSourceDir());

    for (const file of DUCKDB_EXTENSION_FILES) {
      const path = join(out, duckdbExtensionRepositoryPath(), file.path);
      expect(readFileSync(path).byteLength).toBe(file.bytes);
    }
  });

  it("rejects a tampered source before writing any output", async () => {
    const source = tempDir();
    const first = DUCKDB_EXTENSION_FILES[0]!;
    const file = join(source, first.path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "not the extension");
    const out = tempDir();

    await expect(copyDuckDBExtensions(out, source)).rejects.toThrow(first.path);
    expect(existsSync(join(out, duckdbExtensionRepositoryPath()))).toBe(false);
  });

  it("locates the extension package the project installs, not a CLI copy", () => {
    const source = duckdbExtensionSourceDir();

    expect(basename(source)).toBe("duckdb-extensions");
    expect(existsSync(join(source, DUCKDB_EXTENSION_FILES[0]!.path))).toBe(
      true,
    );
  });

  it("answers nothing for a project that does not install the package", () => {
    // Arrange
    const project = tempDir();

    // Act
    const source = resolveDuckDBExtensionSourceDir(project);

    // Assert
    expect(source).toBeNull();
  });

  it("answers the installed tree for a project that does", () => {
    // Act
    const source = resolveDuckDBExtensionSourceDir();

    // Assert
    expect(source).toBe(duckdbExtensionSourceDir());
  });
});

describe("verifyDuckDBExtensionBytes", () => {
  it("accepts bytes that match the expected size and hash", () => {
    const bytes = Buffer.from("PAR1");
    const spec = {
      name: "parquet" as const,
      platform: "eh" as const,
      path: "v1.4.3/wasm_eh/parquet.duckdb_extension.wasm",
      bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };

    expect(() =>
      verifyDuckDBExtensionBytes("parquet", bytes, spec),
    ).not.toThrow();
  });
});
