import { ConfigFieldError, locatedError } from "./biac-config-error.js";
import { jsLiteral } from "./js-literal.js";
import { checkDirectoryTitles } from "./directory-titles.js";
import { discoverPages } from "./discover-pages.js";
import { buildNavTree } from "./nav-tree.js";
import { pageSqlBlocks } from "./page-sql-blocks.js";
import type { PageScanCache } from "./page-scan-cache.js";
import { tablesForBlocks } from "./tables-for-blocks.js";
import type {
  ProjectConfig,
  DirectoryTitles,
  DiscoveredPageEntry,
  SqlBlock,
  SqlTableMap,
} from "./types.js";

/** Module id prefix that resolves to one page file under `pages/`. */
export const VIRTUAL_PAGE_PREFIX = "virtual:biac-page/";

/**
 * Source of the `virtual:biac-pages` module: one entry per page with a lazy
 * `load`, the sidebar `navTree` (folders named by `directories`), and `subscribePageUpdates`.
 *
 * In dev the manifest is the HMR boundary for page edits: it accepts every
 * page module as a dependency, so a content edit stops propagating here
 * instead of dead-ending into a full reload. The accept callback receives
 * the re-fetched page module, `load` serves it from then on, and listeners
 * (the router) re-run their loaders. `import.meta.hot` is undefined in a
 * production build, so the guarded block is dropped there.
 *
 * @example
 * manifestModuleSource([{ route: "/", file: "pages/index.md", isIndex: true }], {});
 * // → "const hotPageModules = new Map();\n…export const pages = [\n  { route: \"/\", …"
 */
export function manifestModuleSource(
  entries: DiscoveredPageEntry[],
  directories: DirectoryTitles,
  projectTables: SqlTableMap = {},
  pageBlocks: ReadonlyMap<string, readonly SqlBlock[]> = new Map(),
  snapshotPages: ReadonlySet<string> = new Set(),
): string {
  return [
    "const hotPageModules = new Map();",
    "const pageUpdateListeners = new Set();",
    `export const pages = [\n${entries.map((entry) => entryRow(entry, projectTables, pageBlocks, snapshotPages)).join(",\n")}\n];`,
    `export const navTree = ${jsLiteral(buildNavTree(entries, directories))};`,
    "export function subscribePageUpdates(listener) {",
    "  pageUpdateListeners.add(listener);",
    "  return () => void pageUpdateListeners.delete(listener);",
    "}",
    ...hotAcceptBlock(entries),
  ].join("\n");
}

/**
 * One manifest row. `sqlTables` is only the project/page tables the page's
 * own blocks name, so a route loader starts the DuckDB worker only when the
 * page actually queries data — a prose page carries no tables at all.
 */
function entryRow(
  entry: DiscoveredPageEntry,
  projectTables: SqlTableMap,
  pageBlocks: ReadonlyMap<string, readonly SqlBlock[]>,
  snapshotPages: ReadonlySet<string>,
): string {
  const file = jsLiteral(entry.file);
  const blocks = pageBlocks.get(entry.file) ?? [];
  const tables = tablesForBlocks(blocks, {
    ...entry.sqlTables,
    ...projectTables,
  });
  const fields = [
    `route: ${jsLiteral(entry.route)}`,
    `file: ${file}`,
    `isIndex: ${entry.isIndex}`,
    entry.title === undefined ? null : `title: ${jsLiteral(entry.title)}`,
    entry.sidebarPosition === undefined
      ? null
      : `sidebarPosition: ${jsLiteral(entry.sidebarPosition)}`,
    entry.sidebar === undefined ? null : `sidebar: ${entry.sidebar}`,
    entry.header === undefined ? null : `header: ${entry.header}`,
    Object.keys(tables).length === 0 ? null : `sqlTables: ${jsLiteral(tables)}`,
    snapshotPages.has(entry.file) ? "querySnapshots: true" : null,
    `load: async () => hotPageModules.get(${file}) ?? import(${pageId(entry)})`,
  ];
  return `  { ${fields.filter(Boolean).join(", ")} }`;
}

/**
 * Vite reads accepted dependencies only from string literals, so every page
 * id is spelled out. A manifest without pages accepts nothing — adding the
 * first page changes the manifest, which reloads anyway.
 */
function hotAcceptBlock(entries: DiscoveredPageEntry[]): string[] {
  if (entries.length === 0) return [];
  return [
    "if (import.meta.hot) {",
    `  import.meta.hot.accept([${entries.map(pageId).join(", ")}], (modules) => {`,
    `    const files = ${jsLiteral(entries.map((entry) => entry.file))};`,
    "    modules.forEach((mod, i) => mod && hotPageModules.set(files[i], mod));",
    "    pageUpdateListeners.forEach((listener) => listener());",
    "  });",
    "}",
    "",
  ];
}

function pageId(entry: DiscoveredPageEntry): string {
  return jsLiteral(VIRTUAL_PAGE_PREFIX + entry.file);
}

/**
 * The `virtual:biac-pages` source, failing at the `biac.config.ts` key when
 * a `directories` title names a folder with no page — which fails
 * `vite build` and puts vite's overlay, linked to the key, over the dev app.
 *
 * @example
 * checkedManifestSource(root, config.directories, join(root, "biac.config.ts"));
 */
export function checkedManifestSource(
  root: string,
  directories: DirectoryTitles,
  configFile: string,
  projectTables: SqlTableMap = {},
  entries?: DiscoveredPageEntry[],
  cache?: PageScanCache,
  snapshotPages: ReadonlySet<string> = new Set(),
): string {
  const pages = entries ?? discoverPages(root, cache?.pages);
  try {
    checkDirectoryTitles(directories, pages);
  } catch (error) {
    if (error instanceof ConfigFieldError)
      throw locatedError(error, configFile);
    throw error;
  }
  const pageBlocks = pageBlocksFor(root, pages, cache);
  return manifestModuleSource(
    pages,
    directories,
    projectTables,
    pageBlocks,
    snapshotPages,
  );
}

function pageBlocksFor(
  root: string,
  entries: readonly DiscoveredPageEntry[],
  cache?: PageScanCache,
): Map<string, SqlBlock[]> {
  return new Map(
    entries.map((entry) => [
      entry.file,
      pageSqlBlocks(root, entry.file, cache?.sqlBlocks),
    ]),
  );
}

/**
 * True when a page change alters what `virtual:biac-pages` would serve. An
 * edit that breaks discovery (front-matter that no longer parses) counts as
 * unchanged: reloading would re-run discovery, fail the manifest module and
 * leave the browser with no app at all. The served manifest stays, and the
 * edited page's own module reports the error. A broken config counts as
 * unchanged too — its own reload already put the error on screen.
 *
 * @example
 * if (await manifestChanged(root, getConfig, servedManifest)) invalidate();
 */
export async function manifestChanged(
  root: string,
  getConfig: () => Promise<ProjectConfig>,
  servedManifest: string | undefined,
  cache?: PageScanCache,
): Promise<boolean> {
  try {
    const { directories, sqlTables } = await getConfig();
    const entries = discoverPages(root, cache?.pages);
    const pageBlocks = pageBlocksFor(root, entries, cache);
    return (
      manifestModuleSource(entries, directories, sqlTables, pageBlocks) !==
      servedManifest
    );
  } catch {
    return false;
  }
}
