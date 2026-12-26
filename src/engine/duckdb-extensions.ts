import { createHash } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  DUCKDB_EXTENSION_FILES,
  duckdbExtensionRepositoryPath,
  type DuckDBExtensionFile,
} from "../contract/duckdb-extensions.js";

/**
 * The `@biac/duckdb-extensions` package installed in `projectRoot`, whose
 * `v<version>/wasm_<platform>/` tree is the repository DuckDB reads. The
 * project resolves it like any other dependency, so a project that never
 * installs the package has no extension tree here; `@biac/cli` carries no
 * copy of its own.
 *
 * @example
 * duckdbExtensionSourceDir(); // "<project>/node_modules/@biac/duckdb-extensions"
 */
export function duckdbExtensionSourceDir(
  projectRoot: string = process.cwd(),
): string {
  return dirname(
    createRequire(join(projectRoot, "package.json")).resolve(
      "@biac/duckdb-extensions/package.json",
    ),
  );
}

/**
 * The project's extension tree, or `null` when the project never installed
 * `@biac/duckdb-extensions`. The package is opt-in, so absence is a normal
 * state: the browser then fetches extensions from DuckDB's host.
 *
 * @example
 * resolveDuckDBExtensionSourceDir("/srv/site"); // null, or the installed tree
 */
export function resolveDuckDBExtensionSourceDir(
  projectRoot: string = process.cwd(),
): string | null {
  try {
    return duckdbExtensionSourceDir(projectRoot);
  } catch (error) {
    if (isModuleNotFound(error)) return null;
    throw error;
  }
}

function isModuleNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "MODULE_NOT_FOUND"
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
  await copyDuckDBExtensionFiles(outDir, sourceDir);
}

/**
 * Copies an extension tree already verified in this build, skipping a second
 * SHA-256 pass over the same bytes.
 *
 * @example
 * verifyDuckDBExtensionFiles(source);
 * await copyVerifiedDuckDBExtensions("/site/build", source);
 */
export async function copyVerifiedDuckDBExtensions(
  outDir: string,
  sourceDir: string,
): Promise<void> {
  await copyDuckDBExtensionFiles(outDir, sourceDir);
}

async function copyDuckDBExtensionFiles(
  outDir: string,
  sourceDir: string,
): Promise<void> {
  const repositoryDir = join(outDir, duckdbExtensionRepositoryPath());
  for (const file of DUCKDB_EXTENSION_FILES) {
    const destination = join(repositoryDir, file.path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(sourceDir, file.path), destination);
  }
}

/** Reads one extension file or throws naming the path, pinned shape and the command that fetches it. */
function readExtensionFile(path: string, file: DuckDBExtensionFile): Buffer {
  try {
    return readFileSync(path);
  } catch (cause) {
    throw new Error(
      `missing DuckDB extension ${path} (expected ${file.bytes} bytes, sha256 ${file.sha256}); node scripts/fetch-duckdb-extensions.mjs fetches and verifies the pinned files`,
      { cause },
    );
  }
}
