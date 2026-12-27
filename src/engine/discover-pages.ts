import { existsSync, globSync } from "node:fs";
import { join, sep } from "node:path";
import { basename, dirname } from "node:path/posix";
import { pageChrome } from "./page-chrome-frontmatter.js";
import { sqlTableMap } from "./sql-frontmatter.js";
import { readPageFrontmatter } from "./page-frontmatter.js";
import { isPageIconName } from "./page-icon-frontmatter.js";
import type { PageFrontmatter, DiscoveredPageEntry } from "./types.js";

type NavFields = Pick<
  DiscoveredPageEntry,
  "title" | "sidebarPosition" | "icon" | "sidebar" | "header"
>;

/**
 * Maps every `.md`/`.mdx` file under `pages/` in a project root to a route
 * manifest entry — `pages/index.md` serves "/", `pages/a/index.md` serves
 * "/a", any other file serves its path. A missing or empty `pages/`
 * directory yields an empty manifest.
 *
 * @example
 * discoverPages("/site");
 * // → [{ route: "/", file: "pages/index.md", isIndex: true }]
 */
export function discoverPages(projectRoot: string): DiscoveredPageEntry[] {
  const pagesDir = join(projectRoot, "pages");
  if (!existsSync(pagesDir)) return [];

  const files = globSync("**/*.{md,mdx}", {
    cwd: pagesDir,
    exclude: (path) => path.split("/").includes("node_modules"),
  });

  const byRoute = new Map<string, DiscoveredPageEntry>();
  for (const file of files) {
    const relativeFile = file.split(sep).join("/");
    // A page deleted between the glob and the read (common mid-edit) is
    // skipped — the remove event invalidates the manifest for the next load.
    let frontmatter: PageFrontmatter;
    try {
      frontmatter = readPageFrontmatter(
        join(pagesDir, relativeFile),
        `pages/${relativeFile}`,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    const entry = toEntry(relativeFile, frontmatter);
    const existing = byRoute.get(entry.route);
    if (existing) {
      throw new Error(
        `Duplicate page route "${entry.route}" produced by "${existing.file}" and "${entry.file}"`,
      );
    }
    byRoute.set(entry.route, entry);
  }
  return [...byRoute.values()].sort((a, b) => comparePageFiles(a.file, b.file));
}

/**
 * The route a page file serves, keyed by its project-relative path:
 * `pages/index.md` → "/", `pages/a/index.md` → "/a", `pages/a.md` → "/a".
 *
 * @example
 * pageFileRoute("pages/nested/allocation.md"); // → "/nested/allocation"
 */
export function pageFileRoute(file: string): string {
  const relativeFile = file.startsWith("pages/")
    ? file.slice("pages/".length)
    : file;
  const stem = relativeFile.replace(/\.(md|mdx)$/, "");
  if (basename(stem) !== "index") return `/${stem}`;
  const dir = dirname(stem);
  return dir === "." ? "/" : `/${dir}`;
}

/**
 * Orders two page files by the route they serve, the manifest's order.
 *
 * @example
 * ["pages/other.md", "pages/index.md"].sort(comparePageFiles);
 * // → ["pages/index.md", "pages/other.md"]
 */
export function comparePageFiles(a: string, b: string): number {
  const routeA = pageFileRoute(a);
  const routeB = pageFileRoute(b);
  if (routeA === routeB) return 0;
  return routeA < routeB ? -1 : 1;
}

function toEntry(
  relativeFile: string,
  frontmatter: PageFrontmatter,
): DiscoveredPageEntry {
  const stem = relativeFile.replace(/\.(md|mdx)$/, "");
  const file = `pages/${relativeFile}`;
  const route = pageFileRoute(file);
  const sqlTables = pageSqlTables(relativeFile, frontmatter);
  if (basename(stem) !== "index") {
    return {
      route,
      file,
      isIndex: false,
      ...navFields(frontmatter),
      ...sqlTables,
    };
  }
  return {
    route,
    file,
    isIndex: true,
    ...navFields(frontmatter),
    ...sqlTables,
  };
}

/** The page's `sql:` sources, absent when it declares none. */
function pageSqlTables(
  relativeFile: string,
  frontmatter: PageFrontmatter,
): Pick<DiscoveredPageEntry, "sqlTables"> {
  const tables = sqlTableMap(
    frontmatter.sql,
    `front-matter in pages/${relativeFile}`,
  );
  return Object.keys(tables).length === 0 ? {} : { sqlTables: tables };
}

/**
 * The front-matter fields nav and chrome care about. `title` coerces like
 * the page compiler's title resolution (a numeric title renders as text); a
 * non-number `sidebar_position`, an `icon` outside the catalog and a
 * non-boolean chrome switch are dropped rather than breaking the nav —
 * `compilePage` reports the icon and the switch.
 */
function navFields(frontmatter: PageFrontmatter): NavFields {
  const fields: NavFields = pageChrome(frontmatter);
  if (frontmatter.title != null) fields.title = String(frontmatter.title);
  if (typeof frontmatter.sidebar_position === "number") {
    fields.sidebarPosition = frontmatter.sidebar_position;
  }
  if (isPageIconName(frontmatter.icon)) fields.icon = frontmatter.icon;
  return fields;
}
