import { compilePage } from "./compile-page.js";
import {
  componentContributions,
  type ComponentContribution,
} from "./component-contributions.js";
import { didYouMean } from "./closest-key.js";
import { diskComponentFiles } from "./disk-component-files.js";
import { readFileUnder } from "./disk-files.js";
import { diskPartialFiles } from "./disk-partial-files.js";
import { diskQueryFiles } from "./disk-query-files.js";
import { discoverPages } from "./discover-pages.js";
import { pageNavName } from "./nav-tree.js";
import {
  listProjectSources,
  readProjectSource,
  tableCatalog,
} from "./project-catalog-sources.js";
import type {
  ComponentCatalogEntry,
  PageCatalogEntry,
  ProjectCatalog,
  QueryBlockCatalogEntry,
  QueryCatalog,
  QueryFileCatalogEntry,
} from "./project-catalog-types.js";
import type { ProjectContext } from "./project-context.js";
import type {
  CompiledPage,
  DiscoveredPageEntry,
  Includes,
  ProjectConfig,
  QueryFiles,
} from "./types.js";

export type { ProjectCatalog };

const QUERY_FILE_PREFIX = "/queries/";

interface CompiledProject {
  config: ProjectConfig;
  pages: { entry: DiscoveredPageEntry; compiled: CompiledPage }[];
}

interface InlineQuery extends QueryBlockCatalogEntry {
  sql: string;
}

/**
 * Read-only project inspection over the same readers the dev server uses, so
 * an agent sees exactly the pages, queries and sources the app compiles.
 *
 * @example
 * const catalog = projectCatalog(projectContext(projectPaths("/site")));
 * await catalog.listPages(); // → [{ route: "/", file: "pages/index.md", title: "Home" }]
 */
export function projectCatalog(context: ProjectContext): ProjectCatalog {
  return {
    listPages: () => listPages(context),
    readPage: (route) => readPage(context, route),
    listQueries: () => listQueries(context),
    readQuery: (name, page) => readQuery(context, name, page),
    listSources: () => listProjectSources(context),
    readSource: (name, kind, page) =>
      readProjectSource(context, name, kind, page),
    listComponents: () => listComponents(context),
    readComponent: (name) => readComponent(context, name),
  };
}

async function listPages(context: ProjectContext): Promise<PageCatalogEntry[]> {
  return discoverPages(context.paths.root).map((entry) => ({
    route: entry.route,
    file: entry.file,
    title: pageNavName(entry),
  }));
}

async function readPage(
  context: ProjectContext,
  route: string,
): Promise<string> {
  const entry = discoverPages(context.paths.root).find(
    (candidate) => candidate.route === route,
  );
  if (entry === undefined) throw unknownPage(route);
  return pageSource(context, entry);
}

async function listQueries(context: ProjectContext): Promise<QueryCatalog> {
  const queryFiles = diskQueryFiles(context.paths.root);
  const { config, pages } = await compileProject(
    context,
    queryFiles,
    projectIncludes(context),
  );
  const blocks = pages
    .flatMap(({ entry, compiled }) => inlineQueries(entry, compiled))
    .map(({ name, page, file }) => ({ name, page, file }));
  const files = (await queryFiles.list()).map(queryFileEntry);
  const entries = pages.map(({ entry }) => entry);
  return { blocks, files, tables: tableCatalog(config.sqlTables, entries) };
}

async function readQuery(
  context: ProjectContext,
  name: string,
  page?: string,
): Promise<string> {
  const queryFiles = diskQueryFiles(context.paths.root);
  if (name.startsWith(QUERY_FILE_PREFIX)) {
    return readQueryFile(queryFiles, name);
  }
  const { pages } = await compileProject(
    context,
    queryFiles,
    projectIncludes(context),
  );
  const candidates = pages
    .flatMap(({ entry, compiled }) => inlineQueries(entry, compiled))
    .filter((candidate) => candidate.name === name);
  return selectInlineQuery(name, page, candidates);
}

async function pageSource(
  context: ProjectContext,
  entry: DiscoveredPageEntry,
): Promise<string> {
  const source = await readFileUnder(context.paths.root, entry.file);
  if (source === undefined) throw unreadablePage(entry.route, entry.file);
  return source;
}

/** The project's include sources: `partials/` and `components/` under its root. */
function projectIncludes(context: ProjectContext): Includes {
  const root = context.paths.root;
  return {
    partials: diskPartialFiles(root),
    components: diskComponentFiles(root),
  };
}

async function compileProject(
  context: ProjectContext,
  queryFiles: QueryFiles,
  includes: Includes,
): Promise<CompiledProject> {
  const config = await context.getConfig();
  const pages = await Promise.all(
    discoverPages(context.paths.root).map(async (entry) => ({
      entry,
      compiled: await compilePage(
        await pageSource(context, entry),
        entry.file,
        config.sqlTables,
        config.brand,
        queryFiles,
        context.getTranslations,
        includes,
      ),
    })),
  );
  return { config, pages };
}

function inlineQueries(
  entry: DiscoveredPageEntry,
  compiled: CompiledPage,
): InlineQuery[] {
  return compiled.sqlBlocks
    .filter((block) => !block.name.startsWith(QUERY_FILE_PREFIX))
    .map((block) => ({
      name: block.name,
      page: entry.route,
      file: entry.file,
      sql: block.sql,
    }));
}

function queryFileEntry(file: string): QueryFileCatalogEntry {
  return {
    name: `${QUERY_FILE_PREFIX}${file.replace(/\.sql$/, "")}`,
    file: `queries/${file}`,
  };
}

async function readQueryFile(
  queryFiles: QueryFiles,
  name: string,
): Promise<string> {
  const relative = `${name.slice(QUERY_FILE_PREFIX.length)}.sql`;
  if (/(^|\/)(\.{1,2})?(\/|$)/.test(relative)) throw unknownQuery(name);
  const sql = await queryFiles.read(relative);
  if (sql === undefined) throw unknownQuery(name);
  return sql;
}

function selectInlineQuery(
  name: string,
  page: string | undefined,
  candidates: readonly InlineQuery[],
): string {
  if (page !== undefined) return selectQueryOnPage(name, page, candidates);
  if (candidates.length === 0) throw unknownQuery(name);
  if (candidates.length > 1) throw ambiguousQuery(name, candidates);
  return candidates[0]!.sql;
}

function selectQueryOnPage(
  name: string,
  page: string,
  candidates: readonly InlineQuery[],
): string {
  const matching = candidates.filter((candidate) => candidate.page === page);
  if (matching.length === 0) throw unknownQueryOnPage(name, page);
  return matching[0]!.sql;
}

async function listComponents(
  context: ProjectContext,
): Promise<ComponentCatalogEntry[]> {
  return (await projectComponents(context)).map(componentEntry);
}

async function readComponent(
  context: ProjectContext,
  name: string,
): Promise<string> {
  const components = await projectComponents(context);
  const match = components.find((component) => component.name === name);
  if (match === undefined) throw unknownComponent(name, components);
  const source = await readFileUnder(context.paths.root, match.file);
  if (source === undefined) throw unreadableComponent(name, match.file);
  return source;
}

/**
 * The components the compile would publish, from the same reader every page
 * call site is checked against — a component file is its registration.
 */
function projectComponents(
  context: ProjectContext,
): Promise<ComponentContribution[]> {
  return componentContributions(diskComponentFiles(context.paths.root));
}

function componentEntry({
  name,
  file,
  description,
  attributes,
}: ComponentContribution): ComponentCatalogEntry {
  return {
    name,
    file,
    ...(description === undefined ? {} : { description }),
    attributes,
  };
}

function unknownComponent(
  name: string,
  components: readonly ComponentContribution[],
): Error {
  const names = components.map((component) => component.name);
  if (names.length === 0) {
    return new Error(
      `Unknown component ${JSON.stringify(name)} — this project declares no components. Expected a markdown file directly in components/ (for example components/${name}.md); list_components reports the ones it finds.`,
    );
  }
  return new Error(
    `Unknown component ${JSON.stringify(name)}. Expected a tag name from list_components${didYouMean(name, names)}.`,
  );
}

function unreadableComponent(name: string, file: string): Error {
  return new Error(
    `Component ${JSON.stringify(name)} names ${file}, but that file could not be read. Expected an existing component file under components/.`,
  );
}

function unknownPage(route: string): Error {
  return new Error(
    `Unknown page route ${JSON.stringify(route)}. Expected a route from list_pages (for example "/weekly-review").`,
  );
}

function unreadablePage(route: string, file: string): Error {
  return new Error(
    `Page route ${JSON.stringify(route)} names ${file}, but that file could not be read. Expected an existing page file under pages/.`,
  );
}

function unknownQuery(name: string): Error {
  return new Error(
    // Error text only, not HTML.
    // nosemgrep: javascript.lang.security.html-in-template-string
    `Unknown query ${JSON.stringify(name)}. Expected an inline block name or "/queries/<path>" from list_queries.`,
  );
}

function unknownQueryOnPage(name: string, page: string): Error {
  return new Error(
    `Unknown query ${JSON.stringify(name)} on page ${JSON.stringify(page)}. Expected a page route from list_queries that declares that block.`,
  );
}

function ambiguousQuery(
  name: string,
  candidates: readonly QueryBlockCatalogEntry[],
): Error {
  const where = candidates
    .map((candidate) => `${candidate.page} (${candidate.file})`)
    .join(" and ");
  return new Error(
    `Ambiguous query ${JSON.stringify(name)}: declared on ${where}. Pass page with the route to choose one.`,
  );
}
