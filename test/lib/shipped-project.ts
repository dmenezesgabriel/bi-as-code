import { cpSync, mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export interface ShippedProjectOptions {
  /**
   * Whether the copied project has `@biac/duckdb-extensions` installed — the
   * opt-in package that lets biac serve the pinned extensions same-origin.
   * Defaults to installed, the state SL-101 onward assumes.
   */
  readonly installDuckDBExtensions?: boolean;
}

/**
 * Copies the shipped example project into a temp project dir — `pages/`,
 * `queries/`, `partials/`, `data/` (the `sql:` fixtures), `biac.config.ts`
 * and `translations.yaml` — so test servers run the same tree a user gets,
 * plus the extension package a user who takes the same-origin path installs.
 *
 * @example
 * const root = mkdtempSync(join(tmpdir(), "biac-"));
 * copyShippedProject(root);
 * copyShippedProject(root, { installDuckDBExtensions: false });
 */
export function copyShippedProject(
  projectRoot: string,
  options: ShippedProjectOptions = {},
): void {
  for (const entry of ["pages", "queries", "partials", "data"]) {
    cpSync(join(repoRoot, entry), join(projectRoot, entry), {
      recursive: true,
    });
  }
  for (const file of ["biac.config.ts", "translations.yaml"]) {
    cpSync(join(repoRoot, file), join(projectRoot, file));
  }
  if (options.installDuckDBExtensions ?? true) {
    installDuckDBExtensions(projectRoot);
  }
}

/**
 * Links the workspace package into a project's `node_modules`, the way
 * `pnpm add -D @biac/duckdb-extensions` leaves it.
 *
 * @example
 * installDuckDBExtensions(projectDir);
 */
export function installDuckDBExtensions(projectRoot: string): void {
  const scopeDir = join(projectRoot, "node_modules", "@biac");
  mkdirSync(scopeDir, { recursive: true });
  symlinkSync(
    join(repoRoot, "packages", "duckdb-extensions"),
    join(scopeDir, "duckdb-extensions"),
    "dir",
  );
}

/**
 * Copies the docs project (`docs/`) into a temp project dir, leaving out a
 * local `docs/build/`, so a test server or build never writes into the repo.
 *
 * @example
 * const root = mkdtempSync(join(tmpdir(), "biac-docs-"));
 * copyDocsProject(root);
 */
export function copyDocsProject(projectRoot: string): void {
  const docsRoot = join(repoRoot, "docs");
  cpSync(docsRoot, projectRoot, {
    recursive: true,
    filter: (source) => !source.startsWith(join(docsRoot, "build")),
  });
}
