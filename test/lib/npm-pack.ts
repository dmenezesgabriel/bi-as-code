import { spawnSync } from "node:child_process";

/** One package's `npm pack --dry-run` listing, as `npm publish` would upload it. */
export interface PackResult {
  readonly name: string;
  readonly version: string;
  readonly size: number;
  readonly unpackedSize: number;
  readonly files: { readonly path: string }[];
}

/**
 * What `npm publish` would upload from `packageDir`. `--ignore-scripts` keeps
 * a `prepack` banner off stdout ahead of the JSON, so a caller that needs
 * built output builds it first.
 *
 * @example
 * dryRunPack("/srv/project"); // { size, unpackedSize, files, … }
 */
export function dryRunPack(packageDir: string): PackResult {
  const run = spawnSync(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- the pack listing is what `npm publish` uploads, so it must come from whichever `npm` the caller has on PATH
    "npm",
    ["pack", "--dry-run", "--json", "--ignore-scripts"],
    { cwd: packageDir, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (run.status !== 0) {
    throw new Error(`npm pack --dry-run failed (${run.status}): ${run.stderr}`);
  }
  return (JSON.parse(run.stdout) as PackResult[])[0]!;
}
