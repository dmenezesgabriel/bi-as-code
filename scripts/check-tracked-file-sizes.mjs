#!/usr/bin/env node
// A tracked binary cannot be reviewed, cannot be diffed, and costs every
// clone and every future checkout; an oversized tracked file costs the same
// and usually turns out to be build output or a generated fixture. This guard
// fails — first step of the gate, and in CI before the gate — when git tracks
// either, naming the file, its size and what to do instead. History is not
// rewritten here: this keeps the next one out.
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 512 KiB, just above `pnpm-lock.yaml` (456,571 B at the time of writing) —
 * the largest tracked text file, which a dependency bump moves by a few KB.
 */
const MAX_BYTES = 524_288;

/**
 * Tracked files that are deliberate fixtures rather than build output, each
 * with why it is large. A new entry is a decision: a fixture a test reads
 * cannot be fetched at build time, so it is named here instead.
 */
const FIXTURES = new Map([
  ["data/flights.parquet", "parquet the example project reads"],
  ["data/warehouse.duckdb", "DuckDB file the example project attaches"],
  [
    "test/e2e-browser/fixtures/warehouse.duckdb",
    "copy the remote-source specs attach",
  ],
]);

function main(argv) {
  const root = rootOption(argv);
  const problems = trackedFiles(root)
    .map((path) => problem(path, sizeOf(join(root, path))))
    .filter((problem) => problem !== null);
  if (problems.length === 0) return;
  console.error(problems.join("\n"));
  process.exitCode = 1;
}

function rootOption(argv) {
  const index = argv.indexOf("--root");
  if (index === -1) return REPOSITORY_ROOT;
  const value = argv[index + 1];
  if (value === undefined) {
    throw new Error(
      `check-tracked-file-sizes: --root is ${JSON.stringify(value)} (expected a directory)`,
    );
  }
  return resolve(value);
}

/** Every path in the index, which is what a commit and a clone carry. */
function trackedFiles(root) {
  const listing = execFileSync(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- the guard must read the index with whichever `git` the caller has on PATH, exactly as a commit or a clone does
    "git",
    ["ls-files", "-z"],
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return listing.split("\0").filter((path) => path !== "");
}

/** Bytes on disk, or `null` for a path the index holds but the tree does not. */
function sizeOf(file) {
  return statSync(file, { throwIfNoEntry: false })?.size ?? null;
}

function problem(path, bytes) {
  if (bytes === null) return null;
  if (path.endsWith(".wasm")) {
    return `${path} (${bytes} B) is a binary; fetch or generate it at build time instead of tracking it`;
  }
  if (bytes > MAX_BYTES && !FIXTURES.has(path)) {
    return `${path} (${bytes} B) is over the ${MAX_BYTES} B limit; fetch or generate it at build time instead of tracking it`;
  }
  return null;
}

main(process.argv.slice(2));
