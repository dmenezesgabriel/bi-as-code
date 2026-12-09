import { readFileSync } from "node:fs";
import path from "node:path";

const DOCS_ROOT = path.join(import.meta.dirname, "../../../../../docs");

/**
 * Reads a shipped file from `docs/` — the reference specs assert that what the
 * product serves is what the page says. Shared by every page spec so the
 * docs-root arithmetic lives in one place.
 *
 * @example
 * const page = readDocsFile("pages/sql/translations.md");
 */
export function readDocsFile(relativePath: string): string {
  return readFileSync(path.join(DOCS_ROOT, relativePath), "utf-8");
}
