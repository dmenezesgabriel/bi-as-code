import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { TRANSLATIONS_FILE } from "./translations-file.js";

const CONFIG_FILE = "biac.config.ts";
const VITE_INTERNAL_QUERY_PARAMS = new Set(["import", "t", "v"]);

/** The paths one project's page pipeline addresses, derived from its root. */
export interface ProjectPaths {
  readonly root: string;
  readonly pagesDir: string;
  readonly dataDir: string;
  readonly partialsDir: string;
  readonly componentsDir: string;
  readonly configFile: string;
  readonly translationsFile: string;
}

/**
 * The paths `biac dev` and `biac build` read for one project.
 *
 * @example
 * const paths = projectPaths("/site");
 * paths.pagesDir; // → "/site/pages"
 */
export function projectPaths(projectRoot: string): ProjectPaths {
  const root = resolve(projectRoot);
  return {
    root,
    pagesDir: join(root, "pages"),
    dataDir: join(root, "data"),
    partialsDir: join(root, "partials"),
    componentsDir: join(root, "components"),
    configFile: join(root, CONFIG_FILE),
    translationsFile: join(root, TRANSLATIONS_FILE),
  };
}

/**
 * True for a page module id — a `.md` or `.mdx` file under `pages/` —
 * including the `?import`, `?t=` and `?v=` queries vite adds; a foreign query
 * (`?raw`, `?url`) asks for the source file, not the compiled page.
 *
 * @example
 * isPageFile("/site/pages/index.md?import", projectPaths("/site")); // → true
 */
export function isPageFile(id: string, paths: ProjectPaths): boolean {
  const [file, query] = toPosix(id).split("?");
  if (!file || !isInsidePages(file, paths)) return false;
  if (!file.endsWith(".md") && !file.endsWith(".mdx")) return false;
  // importAnalysis rewrites lazy page imports to `....md?import` — vite-internal
  // queries still compile; foreign ones (`?raw`, `?url`) pass through raw.
  return (
    !query ||
    query
      .split("&")
      .every((param) => VITE_INTERNAL_QUERY_PARAMS.has(param.split("=")[0]!))
  );
}

/**
 * The page's project-relative name, as compile errors and MDX imports name
 * it: `/site/pages/deep/x.md?import` → `pages/deep/x.md`.
 *
 * @example
 * pageFileOf("/site/pages/a.md", projectPaths("/site")); // → "pages/a.md"
 */
export function pageFileOf(id: string, paths: ProjectPaths): string {
  const [file] = toPosix(id).split("?");
  return `pages/${relative(toPosix(paths.pagesDir), file!)}`;
}

/**
 * True for a file under `pages/`, whether or not it is a page module — a
 * virtual page id resolves to a real file only inside that directory.
 *
 * @example
 * isInsidePages("/site/pages/a.md", projectPaths("/site")); // → true
 */
export function isInsidePages(file: string, paths: ProjectPaths): boolean {
  return isInside(toPosix(paths.pagesDir), toPosix(file));
}

/**
 * True for a file under `partials/` — a page fragment, never a page module.
 *
 * @example
 * isPartialFile("/site/partials/deep/footer.mdx", projectPaths("/site")); // → true
 */
export function isPartialFile(file: string, paths: ProjectPaths): boolean {
  const name = toPosix(file);
  if (!name.endsWith(".md") && !name.endsWith(".mdx")) return false;
  return isInside(toPosix(paths.partialsDir), name);
}

/**
 * True for a file under `components/` — a project component, never a page
 * module. A nested file answers true as well: nesting is a discovery error
 * that fails the project, so the watcher must still see the file change.
 *
 * @example
 * isComponentFile("/site/components/KpiCard.md", projectPaths("/site")); // → true
 */
export function isComponentFile(file: string, paths: ProjectPaths): boolean {
  const name = toPosix(file);
  if (!name.endsWith(".md") && !name.endsWith(".mdx")) return false;
  return isInside(toPosix(paths.componentsDir), name);
}

/**
 * True for a file under `data/`; a changed one may refresh a watched query.
 *
 * @example
 * isDataFile("/site/data/a.csv", projectPaths("/site")); // → true
 */
export function isDataFile(file: string, paths: ProjectPaths): boolean {
  return isInside(toPosix(paths.dataDir), toPosix(file));
}

/** True when `file` is a strict descendant of `dir` — not the directory itself, not a sibling share a prefix. */
function isInside(dir: string, file: string): boolean {
  const rest = relative(dir, file);
  return rest !== "" && !rest.startsWith("..") && !isAbsolute(rest);
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}
