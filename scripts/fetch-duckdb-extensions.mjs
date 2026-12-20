#!/usr/bin/env node
// The pinned DuckDB-WASM extension binaries are not tracked by git: this
// script downloads every entry of the package's `extensions.json`, verifies
// its byte count and SHA-256, and writes it into the package (through a
// cache outside git) so `npm pack`, the tests and `biac build` see exactly
// the bytes the manifest pins. An unverified file is never written and never
// accepted, and a copy that no longer verifies is reported instead of
// silently replaced.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_BASE_URL = "https://extensions.duckdb.org";
const DEFAULT_PACKAGE_DIR = join(
  REPOSITORY_ROOT,
  "packages",
  "duckdb-extensions",
);
const DEFAULT_CACHE_DIR = join(
  REPOSITORY_ROOT,
  "node_modules",
  ".cache",
  "duckdb-extensions",
);
const DOWNLOAD_TIMEOUT_MS = 60_000;
const USAGE =
  "--base-url <url>, --package-dir <dir> or --cache-dir <dir>, each with a value";

/**
 * Runs the fetch for one manifest. Every failure prints its own message and
 * leaves exit code 1, so a caller — `prepack`, the gate, CI — stops.
 */
async function main(argv) {
  const options = parseOptions(argv);
  const manifestPath = join(options.packageDir, "extensions.json");
  const entries = readManifest(manifestPath);
  for (const entry of entries) {
    await place(entry, options);
  }
}

function parseOptions(argv) {
  const options = {
    baseUrl: DEFAULT_BASE_URL,
    packageDir: DEFAULT_PACKAGE_DIR,
    cacheDir: DEFAULT_CACHE_DIR,
  };
  const flags = {
    "--base-url": "baseUrl",
    "--package-dir": "packageDir",
    "--cache-dir": "cacheDir",
  };
  const paths = new Set(["packageDir", "cacheDir"]);
  for (let index = 0; index < argv.length; index += 2) {
    const key = flags[argv[index]];
    const value = argv[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(
        `fetch-duckdb-extensions: unknown option ${argv[index]} (expected ${USAGE})`,
      );
    }
    options[key] = paths.has(key) ? resolve(value) : value;
  }
  if (!/^https?:\/\//.test(options.baseUrl)) {
    throw new Error(
      `fetch-duckdb-extensions: --base-url is ${options.baseUrl} (expected an http or https URL)`,
    );
  }
  return options;
}

/** The manifest's entries, or an error naming the manifest and the offending field. */
function readManifest(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const field of ["version", "revision"]) {
    assertString(manifestPath, field, manifest[field]);
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error(
      `DuckDB extension manifest ${manifestPath}: files is ${JSON.stringify(manifest.files)} (expected a non-empty array)`,
    );
  }
  manifest.files.forEach((entry, index) =>
    assertEntry(manifestPath, index, entry),
  );
  return manifest.files;
}

function assertString(manifestPath, field, value) {
  if (typeof value === "string" && value !== "") return;
  throw new Error(
    `DuckDB extension manifest ${manifestPath}: ${field} is ${JSON.stringify(value)} (expected a non-empty string)`,
  );
}

function assertEntry(manifestPath, index, entry) {
  const label = `DuckDB extension manifest ${manifestPath}: files[${index}]`;
  if (typeof entry?.path !== "string" || entry.path === "") {
    throw new Error(
      `${label}.path is ${JSON.stringify(entry?.path)} (expected a non-empty relative path)`,
    );
  }
  if (!Number.isInteger(entry.bytes) || entry.bytes <= 0) {
    throw new Error(
      `${label}.bytes is ${JSON.stringify(entry.bytes)} (expected a positive integer)`,
    );
  }
  if (
    typeof entry.sha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(entry.sha256)
  ) {
    throw new Error(
      `${label}.sha256 is ${JSON.stringify(entry.sha256)} (expected 64 lower-case hex digits)`,
    );
  }
}

/**
 * Puts one entry in the package and in the cache: a copy that verifies is
 * reused, a missing one is copied from its verified twin, and only when
 * neither exists is it downloaded. Both copies we hold are verified on every
 * run, so a corrupted cache or package file is reported rather than used.
 */
async function place(entry, options) {
  const cached = join(options.cacheDir, entry.path);
  const target = join(options.packageDir, entry.path);
  const cachedOk = existsSync(cached) && verifyFile(cached, entry, true);
  const targetOk = existsSync(target) && verifyFile(target, entry, false);
  if (cachedOk && targetOk) return report("verified", entry);
  if (cachedOk) {
    copy(cached, target);
    return report("cached", entry);
  }
  if (targetOk) {
    copy(target, cached);
    return report("verified", entry);
  }
  const bytes = await download(entry, options);
  store(bytes, cached, target);
  report("fetched", entry);
}

/** Writes the cache through a `.part` file, so a partial download is never a cache hit, then copies it into the package. */
function store(bytes, cached, target) {
  mkdirSync(dirname(cached), { recursive: true });
  const partial = `${cached}.part`;
  writeFileSync(partial, bytes);
  renameSync(partial, cached);
  copy(cached, target);
}

function copy(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function report(status, entry) {
  console.log(
    `${status} ${entry.path} (${entry.bytes} bytes, sha256 ${entry.sha256})`,
  );
}

/** True when the file holds exactly the pinned bytes; throws naming file, expected and actual otherwise. */
function verifyFile(file, entry, removable) {
  const bytes = readFileSync(file);
  if (matches(bytes, entry)) return true;
  const hint = removable
    ? ` (remove ${file} and run again to download it)`
    : "";
  throw new Error(`${mismatch(file, bytes, entry)}${hint}`);
}

function verifyBytes(label, bytes, entry) {
  if (matches(bytes, entry)) return;
  throw new Error(mismatch(label, bytes, entry));
}

function matches(bytes, entry) {
  return (
    bytes.byteLength === entry.bytes &&
    createHash("sha256").update(bytes).digest("hex") === entry.sha256
  );
}

function mismatch(label, bytes, entry) {
  const actual = createHash("sha256").update(bytes).digest("hex");
  return `DuckDB extension ${label}: expected ${entry.bytes} bytes, sha256 ${entry.sha256}; got ${bytes.byteLength} bytes, sha256 ${actual}`;
}

async function download(entry, options) {
  const url = `${options.baseUrl.replace(/\/$/, "")}/${entry.path}`;
  const response = await request(entry, url);
  const bytes = Buffer.from(await response.arrayBuffer());
  verifyBytes(entry.path, bytes, entry);
  return bytes;
}

async function request(entry, url) {
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch (cause) {
    throw new Error(
      `DuckDB extension ${entry.path}: download from ${url} failed: ${cause.message}`,
      { cause },
    );
  }
  if (!response.ok) {
    throw new Error(
      `DuckDB extension ${entry.path}: download from ${url} answered ${response.status} ${response.statusText}`,
    );
  }
  return response;
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
