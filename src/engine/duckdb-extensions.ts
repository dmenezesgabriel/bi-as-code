import { createHash } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DUCKDB_EXTENSION_FILES,
  duckdbExtensionRepositoryPath,
  type DuckDBExtensionFile,
} from "../contract/duckdb-extensions.js";

/**
 * The bundled `duckdb-extensions/` directory, at the package root. Both the
 * source module (`src/engine/`) and its compiled twin (`dist/engine/`) sit
 * two levels below it, so one relative URL finds the verified tree in the
 * repository and in the published package alike.
 *
 * @example
 * duckdbExtensionSourceDir(); // "<package root>/duckdb-extensions"
 */
export function duckdbExtensionSourceDir(): string {
  return join(
    fileURLToPath(new URL("../..", import.meta.url)),
    "duckdb-extensions",
  );
}

/**
 * Checks one extension's bytes against the pinned manifest, throwing with
 * both the offending and expected sizes/hashes when either differs. Pure so
 * the checksum invariant is property-tested and callers can verify a buffer
 * before writing it.
 *
 * @example
 * verifyDuckDBExtensionBytes("parquet", bytes, DUCKDB_EXTENSION_FILES[0]!);
 */
export function verifyDuckDBExtensionBytes(
  label: string,
  bytes: Uint8Array,
  expected: DuckDBExtensionFile,
): void {
  const actualSha = createHash("sha256").update(bytes).digest("hex");
  if (bytes.byteLength === expected.bytes && actualSha === expected.sha256) {
    return;
  }
  throw new Error(
    `DuckDB extension ${label} is ${bytes.byteLength} bytes, expected ${expected.bytes}; sha256 ${actualSha}, expected ${expected.sha256}`,
  );
}

/**
 * Verifies every pinned extension file in `sourceDir` — its existence, byte
 * length and SHA-256 — before a build copies or the dev server serves them.
 *
 * @example
 * verifyDuckDBExtensionFiles(); // throws naming the first mismatched file
 */
export function verifyDuckDBExtensionFiles(
  sourceDir: string = duckdbExtensionSourceDir(),
): void {
  for (const file of DUCKDB_EXTENSION_FILES) {
    const path = join(sourceDir, file.path);
    const bytes = readExtensionFile(path, file);
    verifyDuckDBExtensionBytes(path, bytes, file);
  }
}

/**
 * Copies the verified extension tree into a build output under
 * `_duckdb/<revision>/v<version>/wasm_<platform>/`, which DuckDB's custom
 * repository layout appends to. Verification runs before the first write so
 * a tampered package leaves no partial repository behind.
 *
 * @example
 * await copyDuckDBExtensions("/site/build");
 */
export async function copyDuckDBExtensions(
  outDir: string,
  sourceDir: string = duckdbExtensionSourceDir(),
): Promise<void> {
  verifyDuckDBExtensionFiles(sourceDir);
  const repositoryDir = join(outDir, duckdbExtensionRepositoryPath());
  for (const file of DUCKDB_EXTENSION_FILES) {
    const destination = join(repositoryDir, file.path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(sourceDir, file.path), destination);
  }
}

/** Reads one extension file or throws naming the path and pinned shape. */
function readExtensionFile(path: string, file: DuckDBExtensionFile): Buffer {
  try {
    return readFileSync(path);
  } catch (cause) {
    throw new Error(
      `missing DuckDB extension ${path} (expected ${file.bytes} bytes, sha256 ${file.sha256})`,
      { cause },
    );
  }
}
