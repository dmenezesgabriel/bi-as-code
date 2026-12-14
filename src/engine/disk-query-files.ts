import { join } from "node:path";
import { listFilesWithExtensions, readFileUnder } from "./disk-files.js";
import type { QueryFiles } from "./types.js";

const QUERY_EXTENSIONS = [".sql"] as const;

/**
 * The project's `<root>/queries/` directory on disk. A name that climbs out
 * of it (`../secret.sql`) reads as missing, so a page cannot inline any
 * other file of the project into its module.
 *
 * @example
 * await diskQueryFiles("/site").read("sales/totals.sql"); // → "select …"
 */
export function diskQueryFiles(root: string): QueryFiles {
  const queriesDir = join(root, "queries");
  return {
    read: (name) => readFileUnder(queriesDir, name),
    list: () => listFilesWithExtensions(queriesDir, QUERY_EXTENSIONS),
  };
}
