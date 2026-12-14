import { normalize } from "node:path/posix";

/**
 * A project-relative `data/…` path, normalized for the site — `./data/a.csv`
 * becomes `data/a.csv` — or `null` when the value names anything else. Both
 * a page's `sql:` table and a declared source's `data/` form resolve through
 * it: `biac dev` mounts `data/` at `/data/` and `biac build` copies the
 * directory as it stands, so a path that leaves it reaches no file the site
 * serves.
 *
 * @example
 * normalizedDataPath("./data/orders.csv"); // → "data/orders.csv"
 * normalizedDataPath("../data/orders.csv"); // → null
 */
export function normalizedDataPath(value: string): string | null {
  const normalized = normalize(value);
  return normalized.startsWith("data/") ? normalized : null;
}
