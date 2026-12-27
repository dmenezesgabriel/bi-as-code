import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * The static Storybook bundle `pnpm storybook:build` writes and the gate's
 * Playwright `webServer` serves. Relative to the repository root.
 */
export const STORYBOOK_BUNDLE_PATH = "dist/storybook";

/** Name of the stamp written inside the bundle once its build succeeds. */
export const STORYBOOK_STAMP_FILE = "storybook-build-stamp.json";

const STAMP_VERSION = 1;
const REBUILD_COMMAND = "pnpm storybook:build";
const STAMP_SHAPE = `{"version":${STAMP_VERSION},"inputsHash":string,"inputs":number}`;

/**
 * Everything that changes `dist/storybook`: Storybook's own config and
 * preview annotations, the SPA sources and stories it bundles, the static
 * directories it copies, the wire contract it aliases, and the lockfile that
 * pins the toolchain and dependencies. Unit and property tests are excluded
 * because Storybook never bundles them.
 */
const STORYBOOK_INPUT_TREE = {
  directories: [
    "src/web/.storybook",
    "src/web/src",
    "src/web/public",
    "src/contract",
    "docs/data",
  ],
  files: [
    "package.json",
    "pnpm-lock.yaml",
    "tsconfig.json",
    "scripts/storybook-build.mjs",
    "src/web/package.json",
    "src/web/tsconfig.json",
  ],
};

/** Test files never reach a Storybook bundle, so editing one is not stale. */
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;

export interface StorybookInputTree {
  directories: readonly string[];
  files: readonly string[];
}

export interface StorybookInputDigest {
  hash: string;
  inputs: number;
}

export interface StorybookBuildStamp {
  version: typeof STAMP_VERSION;
  inputsHash: string;
  inputs: number;
}

/**
 * Every file that feeds the static Storybook build, as sorted POSIX paths
 * relative to `repoRoot`, with its absolute path.
 *
 * @example
 * storybookInputFiles("/repo", STORYBOOK_INPUT_TREE); // [{ relative: "package.json", absolute: "/repo/package.json" }, …]
 */
export function storybookInputFiles(
  repoRoot: string,
  tree: StorybookInputTree = STORYBOOK_INPUT_TREE,
): { relative: string; absolute: string }[] {
  const fromFiles = tree.files.map((relative) => ({
    relative,
    absolute: path.join(repoRoot, relative),
  }));
  const fromDirectories = tree.directories.flatMap((directory) =>
    filesUnder(repoRoot, directory),
  );
  return [...fromFiles, ...fromDirectories]
    .filter(({ absolute }) => existsSync(absolute))
    .sort((left, right) =>
      left.relative < right.relative
        ? -1
        : Number(left.relative > right.relative),
    );
}

function filesUnder(
  repoRoot: string,
  relativeDirectory: string,
): { relative: string; absolute: string }[] {
  const absoluteDirectory = path.join(repoRoot, relativeDirectory);
  if (!existsSync(absoluteDirectory)) return [];
  return readdirSync(absoluteDirectory, { withFileTypes: true }).flatMap(
    (entry) => {
      const child = path.posix.join(relativeDirectory, entry.name);
      if (entry.isDirectory()) return filesUnder(repoRoot, child);
      if (TEST_FILE.test(entry.name)) return [];
      return [{ relative: child, absolute: path.join(repoRoot, child) }];
    },
  );
}

/**
 * SHA-256 over every input's POSIX relative path and content, so a rebuilt or
 * edited source produces a different hash and an unchanged tree stays stable.
 *
 * @example
 * hashStorybookInputs("/repo").hash; // "3f1c…"
 */
export function hashStorybookInputs(
  repoRoot: string,
  tree: StorybookInputTree = STORYBOOK_INPUT_TREE,
): StorybookInputDigest {
  const files = storybookInputFiles(repoRoot, tree);
  const hash = createHash("sha256");
  for (const { relative, absolute } of files) {
    hash.update(relative);
    hash.update("\0");
    hash.update(readFileSync(absolute));
    hash.update("\0");
  }
  return { hash: hash.digest("hex"), inputs: files.length };
}

/** Write the stamp for `bundleDir` from `repoRoot`'s current inputs. */
export function writeStorybookStamp(
  bundleDir: string,
  repoRoot: string,
): StorybookBuildStamp {
  const digest = hashStorybookInputs(repoRoot);
  const stamp: StorybookBuildStamp = {
    version: STAMP_VERSION,
    inputsHash: digest.hash,
    inputs: digest.inputs,
  };
  writeFileSync(
    path.join(bundleDir, STORYBOOK_STAMP_FILE),
    `${JSON.stringify(stamp, null, 2)}\n`,
  );
  return stamp;
}

function isStamp(value: unknown): value is StorybookBuildStamp {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.version === STAMP_VERSION &&
    typeof candidate.inputsHash === "string" &&
    typeof candidate.inputs === "number"
  );
}

/**
 * Read and validate the stamp in `bundleDir`; null when missing, throws on a
 * malformed stamp with the offending file and expected shape.
 */
export function readStorybookStamp(
  bundleDir: string,
): StorybookBuildStamp | null {
  const stampPath = path.join(bundleDir, STORYBOOK_STAMP_FILE);
  if (!existsSync(stampPath)) return null;
  const raw = readFileSync(stampPath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `${stampPath} is not valid JSON (${error instanceof Error ? error.message : String(error)}); expected ${STAMP_SHAPE}. Run ${REBUILD_COMMAND}.`,
    );
  }
  if (!isStamp(parsed)) {
    throw new Error(
      `${stampPath} has unexpected shape ${JSON.stringify(parsed)}; expected ${STAMP_SHAPE}. Run ${REBUILD_COMMAND}.`,
    );
  }
  return parsed;
}

/**
 * Fail loudly unless `bundleDir` was built from `repoRoot`'s current inputs.
 * Both the build script and the static server call this, so a stale bundle
 * never serves the sweep.
 *
 * @example
 * assertStorybookBundleFresh("/repo/dist/storybook", "/repo");
 */
export function assertStorybookBundleFresh(
  bundleDir: string,
  repoRoot: string,
): void {
  const stamp = readStorybookStamp(bundleDir);
  if (stamp === null) {
    throw new Error(
      `${bundleDir} has no ${STORYBOOK_STAMP_FILE}; expected a stamped static Storybook bundle. Run ${REBUILD_COMMAND}.`,
    );
  }
  const digest = hashStorybookInputs(repoRoot);
  if (digest.hash !== stamp.inputsHash) {
    throw new Error(
      `${bundleDir} is stale: source inputs hash ${digest.hash} (${digest.inputs} files) does not match the build stamp ${stamp.inputsHash} (${stamp.inputs} files). Run ${REBUILD_COMMAND}.`,
    );
  }
}
