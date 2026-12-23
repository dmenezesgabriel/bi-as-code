#!/usr/bin/env node
// `tsc` emits one output per source and never removes the output of a source
// that was deleted or renamed, so a rename would leave the old module and its
// source map in `dist/` — and `npm pack` ships them. This prunes the three
// directories `tsconfig.build.json` emits (`src/cli`, `src/engine`,
// `src/contract`) of every output with no source left, and touches nothing
// else under `dist/` (`dist/web`, `dist/storybook` are other tools' output).
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** `tsconfig.build.json`'s include roots, relative to both `src/` and `dist/`. */
const EMITTED_DIRECTORIES = ["cli", "engine", "contract"];

/** Every suffix `tsc` appends to a source stem, longest first. */
const OUTPUT_SUFFIXES = [".js.map", ".d.ts.map", ".js", ".d.ts"];

/** Every extension a compiled source may have. */
const SOURCE_EXTENSIONS = ["ts", "tsx"];

function main(argv) {
  const root = rootOption(argv);
  for (const directory of EMITTED_DIRECTORIES) {
    pruneDirectory(join(root, "dist", directory), join(root, "src", directory));
  }
}

/** Removes each output under `distDirectory` whose source under `srcDirectory` is gone. */
function pruneDirectory(distDirectory, srcDirectory) {
  if (!existsSync(distDirectory)) return;
  for (const entry of readdirSync(distDirectory, { withFileTypes: true })) {
    const output = join(distDirectory, entry.name);
    if (entry.isDirectory()) {
      pruneDirectory(output, join(srcDirectory, entry.name));
      continue;
    }
    if (hasSource(srcDirectory, entry.name)) continue;
    rmSync(output);
  }
}

/** Whether `srcDirectory` still holds the source `outputName` was emitted from. */
function hasSource(srcDirectory, outputName) {
  const stem = withoutSuffix(outputName);
  if (stem === undefined) return true;
  return SOURCE_EXTENSIONS.some((extension) =>
    existsSync(join(srcDirectory, `${stem}.${extension}`)),
  );
}

/** The source stem of an emitted file, or undefined when it is not one. */
function withoutSuffix(outputName) {
  const suffix = OUTPUT_SUFFIXES.find((candidate) =>
    outputName.endsWith(candidate),
  );
  if (suffix === undefined) return undefined;
  return outputName.slice(0, -suffix.length);
}

function rootOption(argv) {
  const index = argv.indexOf("--root");
  if (index === -1) return REPOSITORY_ROOT;
  const value = argv[index + 1];
  if (value === undefined) {
    throw new Error(
      `prune-dist: --root is ${JSON.stringify(value)} (expected a directory)`,
    );
  }
  return resolve(value);
}

main(process.argv.slice(2));
