import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCli } from "../lib/dev-server.js";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Every spec spawns `bin/biac dev`, which runs `dist/` — build it once for
 * the whole run instead of once per worker. The pinned extension binaries
 * are not tracked, so fetch and verify them first: a build or a dev server
 * over a project with `@biac/duckdb-extensions` installs them, and a cold
 * tree would otherwise fail with a missing-extension error.
 */
export default function globalSetup(): void {
  fetchDuckdbExtensions();
  buildCli();
}

function fetchDuckdbExtensions(): void {
  execFileSync(
    process.execPath,
    [join(repoRoot, "scripts/fetch-duckdb-extensions.mjs")],
    { cwd: repoRoot, stdio: "pipe" },
  );
}
