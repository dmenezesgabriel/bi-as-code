import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

/**
 * Loads `<projectRoot>/.env` into `process.env` — the file an author keeps a
 * source URL or a token in, untracked, so `biac.config.ts` can read it
 * without a credential entering the repository.
 *
 * A variable already present in the environment wins, so a deployment's own
 * value (`BIAC_WAREHOUSE_URL` set by a container, `BIAC_BASIC_PASSWORD` by
 * the orchestrator) is never overwritten by a file left in the project. A
 * project without a `.env` loads nothing rather than failing: the file is
 * optional everywhere. Reading is the only failure mode, and it names the
 * file.
 *
 * @example
 * // <project>/.env holds BIAC_WAREHOUSE_URL=https://…/w.duckdb
 * loadProjectEnv("/site");
 * process.env.BIAC_WAREHOUSE_URL; // → "https://…/w.duckdb"
 */
export function loadProjectEnv(projectRoot: string): void {
  const file = join(projectRoot, ".env");
  if (!existsSync(file)) return;
  const values = readEnvFile(file);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

/** Parses the file, turning a malformed line into an error that names the file. */
function readEnvFile(file: string): Record<string, string | undefined> {
  try {
    return parseEnv(readFileSync(file, "utf8"));
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(
      `could not read ${file} as a .env file (expected KEY=value lines): ${reason}`,
    );
  }
}
