import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { resolveContained } from "./contained-path.js";
import { statFile } from "./stat-file.js";

/**
 * The text of the file `name` sits at under `dir`, or `undefined` when it
 * does not exist or climbs out of it — the containment a project directory
 * gives the page pipeline for free, so a reference can never inline another
 * file of the project.
 *
 * @example
 * await readFileUnder("/site/queries", "sales/totals.sql"); // → "select …"
 * await readFileUnder("/site/queries", "../secret.sql"); // → undefined
 */
export async function readFileUnder(
  dir: string,
  name: string,
): Promise<string | undefined> {
  const file = resolveContained(dir, `/${name}`);
  if (file === null || statFile(file) === null) return undefined;
  return readFile(file, "utf8");
}

/**
 * Every file under `dir`, as sorted paths from `dir` with `/` separators
 * (`sales/totals.sql`); an absent directory lists nothing rather than
 * failing a first run.
 *
 * @example
 * await listFilesUnder("/site/data"); // → ["orders.csv", "sales/totals.parquet"]
 */
export async function listFilesUnder(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { recursive: true });
    return entries
      .filter((entry) => statFile(join(dir, entry)) !== null)
      .map((entry) => entry.split(sep).join("/"))
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/**
 * Every file under `dir` whose name ends in one of `extensions`, as paths
 * from `dir` with `/` separators (`sales/totals.sql`); an absent directory
 * lists nothing rather than failing a first run.
 *
 * @example
 * await listFilesWithExtensions("/site/queries", [".sql"]); // → ["totals.sql"]
 */
export async function listFilesWithExtensions(
  dir: string,
  extensions: readonly string[],
): Promise<string[]> {
  const files = await listFilesUnder(dir);
  return files.filter((file) =>
    extensions.some((extension) => file.endsWith(extension)),
  );
}
