#!/usr/bin/env node
// Builds the static Storybook the gate's Playwright webServer serves and
// stamps it with the hash of every source input, so a stale bundle fails
// loudly at serve time instead of passing a sweep against old stories.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  STORYBOOK_BUNDLE_PATH,
  writeStorybookStamp,
} from "../src/web/.storybook/storybook-static.ts";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const bundleDir = join(repoRoot, STORYBOOK_BUNDLE_PATH);

// Clean first: an interrupted build must not leave a bundle that still looks
// complete beside a stale stamp.
rmSync(bundleDir, { recursive: true, force: true });

const require = createRequire(import.meta.url);
const storybookRoot = dirname(require.resolve("storybook/package.json"));
const dispatcher = join(storybookRoot, "dist/bin/dispatcher.js");
const result = spawnSync(
  process.execPath,
  [
    dispatcher,
    "build",
    "--config-dir",
    "src/web/.storybook",
    "--output-dir",
    STORYBOOK_BUNDLE_PATH,
  ],
  { cwd: repoRoot, stdio: "inherit" },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const stamp = writeStorybookStamp(bundleDir, repoRoot);
console.log(
  `Stamped ${STORYBOOK_BUNDLE_PATH} with source hash ${stamp.inputsHash} (${stamp.inputs} inputs)`,
);
