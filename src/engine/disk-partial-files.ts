import { join } from "node:path";
import { listFilesWithExtensions, readFileUnder } from "./disk-files.js";
import type { PartialFiles } from "./types.js";

const PARTIAL_EXTENSIONS = [".md", ".mdx"] as const;

/**
 * The project's `<root>/partials/` directory on disk. A name that climbs out
 * of it (`../pages/a.md`) reads as missing, so a page cannot inline any other
 * file of the project through an include.
 *
 * @example
 * await diskPartialFiles("/site").read("sections/footer.md"); // → "…"
 */
export function diskPartialFiles(root: string): PartialFiles {
  const partialsDir = join(root, "partials");
  return {
    read: (name) => readFileUnder(partialsDir, name),
    list: () => listFilesWithExtensions(partialsDir, PARTIAL_EXTENSIONS),
  };
}
