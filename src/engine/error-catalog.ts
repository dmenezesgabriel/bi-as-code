import { basename, isAbsolute, relative, sep } from "node:path";
import { reservedRouteErrors } from "./build-route-pages.js";
import { compilePage } from "./compile-page.js";
import { isRecord } from "./config-shape.js";
import { diskComponentFiles } from "./disk-component-files.js";
import { readFileUnder } from "./disk-files.js";
import { diskPartialFiles } from "./disk-partial-files.js";
import { diskQueryFiles } from "./disk-query-files.js";
import { discoverPages } from "./discover-pages.js";
import { brokenImages } from "./image-sources.js";
import { brokenLinks } from "./internal-links.js";
import { pageCompileError } from "./page-compile-error.js";
import type { ProjectContext } from "./project-context.js";
import { TRANSLATIONS_FILE } from "./translations-file.js";
import type {
  DiscoveredPageEntry,
  Includes,
  ProjectConfig,
  QueryFiles,
} from "./types.js";

const CONFIG_FILE = "biac.config.ts";
const PAGES_SCOPE = "pages";

/** One project defect, located at its file and, when known, line and column. */
export interface ProjectError {
  /** Project-relative file, e.g. "pages/weekly.md" or "biac.config.ts". */
  file: string;
  message: string;
  line?: number;
  column?: number;
}

interface ErrorPosition {
  file: string;
  line?: number;
  column?: number;
}

interface CompileInputs {
  context: ProjectContext;
  config: ProjectConfig;
  queryFiles: QueryFiles;
  includes: Includes;
}

/**
 * Every project defect as one located list: config, translations, routes,
 * page compiles, internal links and images. An empty list means clean; a
 * failing check never hides the others that do not depend on it.
 *
 * @example
 * await errorCatalog(projectContext(projectPaths("/site")));
 * // → [{ file: "pages/a.md", message: "…", line: 2, column: 8 }]
 */
export async function errorCatalog(
  context: ProjectContext,
): Promise<ProjectError[]> {
  const errors: ProjectError[] = [];
  const root = context.paths.root;
  const config = await capture(() => context.getConfig(), CONFIG_FILE, errors);
  await capture(() => context.getTranslations(), TRANSLATIONS_FILE, errors);
  const pages = await capture(() => discoverPages(root), PAGES_SCOPE, errors);
  if (pages === undefined) return finish(errors, root);
  errors.push(...reservedRouteErrors(pages));
  if (config !== undefined) {
    await collectPageErrors(context, config, pages, errors);
  }
  await collectLinkErrors(root, pages, errors);
  if (config !== undefined) await collectImageErrors(root, config, errors);
  return finish(errors, root);
}

async function capture<T>(
  run: () => T | Promise<T>,
  fallbackFile: string,
  errors: ProjectError[],
): Promise<T | undefined> {
  try {
    return await run();
  } catch (error) {
    errors.push(errorEntry(error, fallbackFile));
    return undefined;
  }
}

async function collectPageErrors(
  context: ProjectContext,
  config: ProjectConfig,
  pages: readonly DiscoveredPageEntry[],
  errors: ProjectError[],
): Promise<void> {
  const inputs: CompileInputs = {
    context,
    config,
    queryFiles: diskQueryFiles(context.paths.root),
    includes: {
      partials: diskPartialFiles(context.paths.root),
      components: diskComponentFiles(context.paths.root),
    },
  };
  const compiled = await capture(
    () => compiledPageErrors(pages, inputs),
    PAGES_SCOPE,
    errors,
  );
  if (compiled !== undefined) errors.push(...compiled);
}

async function compiledPageErrors(
  pages: readonly DiscoveredPageEntry[],
  inputs: CompileInputs,
): Promise<ProjectError[]> {
  const perPage = await Promise.all(
    pages.map((entry) => compiledPageError(entry, inputs)),
  );
  return perPage.flat();
}

async function compiledPageError(
  entry: DiscoveredPageEntry,
  inputs: CompileInputs,
): Promise<ProjectError[]> {
  const source = await readFileUnder(inputs.context.paths.root, entry.file);
  if (source === undefined) return [unreadablePage(entry)];
  try {
    await compilePage(
      source,
      entry.file,
      inputs.config.sqlTables,
      inputs.config.brand,
      inputs.queryFiles,
      inputs.context.getTranslations,
      inputs.includes,
    );
    return [];
  } catch (error) {
    return [errorEntry(error, entry.file)];
  }
}

function unreadablePage(entry: DiscoveredPageEntry): ProjectError {
  return {
    file: entry.file,
    message: `Page route ${JSON.stringify(entry.route)} names ${entry.file}, but that file could not be read. Expected an existing page file under pages/.`,
  };
}

async function collectLinkErrors(
  root: string,
  pages: readonly DiscoveredPageEntry[],
  errors: ProjectError[],
): Promise<void> {
  const links = await capture(
    () => brokenLinks(root, pages),
    PAGES_SCOPE,
    errors,
  );
  if (links === undefined) return;
  errors.push(
    ...links.map((link) => ({
      file: link.file,
      line: link.line,
      message: `Broken internal link ${JSON.stringify(link.href)}: ${link.reason}`,
    })),
  );
}

async function collectImageErrors(
  root: string,
  config: ProjectConfig,
  errors: ProjectError[],
): Promise<void> {
  const images = await capture(
    () => brokenImages(root, config.interpreters),
    PAGES_SCOPE,
    errors,
  );
  if (images === undefined) return;
  errors.push(
    ...images.map((image) => ({
      file: image.file,
      line: image.line,
      message: `Broken image ${JSON.stringify(image.src)}: ${image.reason}`,
    })),
  );
}

function errorEntry(error: unknown, fallbackFile: string): ProjectError {
  const position = locatedPosition(error);
  if (position === undefined) return pageCompileError(error, fallbackFile);
  const raw = error instanceof Error ? error.message : String(error);
  return {
    file: position.file,
    message: stripLocatedPrefix(raw, position),
    ...(position.line === undefined ? {} : { line: position.line }),
    ...(position.column === undefined ? {} : { column: position.column }),
  };
}

function locatedPosition(error: unknown): ErrorPosition | undefined {
  if (!isRecord(error)) return undefined;
  const loc = error.loc;
  if (isRecord(loc) && typeof loc.file === "string") {
    return positioned(loc.file, loc.line, loc.column);
  }
  if (typeof error.id === "string") {
    return positioned(error.id, error.line, error.column);
  }
  return undefined;
}

function positioned(
  file: string,
  line: unknown,
  column: unknown,
): ErrorPosition {
  return {
    file,
    ...(typeof line === "number" ? { line } : {}),
    ...(typeof column === "number" ? { column } : {}),
  };
}

function stripLocatedPrefix(message: string, position: ErrorPosition): string {
  const { file, line, column } = position;
  if (line === undefined || column === undefined) {
    return (
      stripPrefix(message, `Invalid ${basename(file)} — `) ??
      stripPrefix(message, `Invalid ${file} — `) ??
      message
    );
  }
  const prefixes = [
    `Invalid ${basename(file)}:${line}:${column} — `,
    `Invalid ${file}:${line}:${column} — `,
    `Invalid front-matter in ${file}:${line}:${column}: `,
  ];
  for (const prefix of prefixes) {
    const rest = stripPrefix(message, prefix);
    if (rest !== undefined) return rest;
  }
  return message;
}

function stripPrefix(text: string, prefix: string): string | undefined {
  if (!text.startsWith(prefix)) return undefined;
  return text.slice(prefix.length);
}

/** Deduplicates identical entries and names files relative to the project root. */
function finish(errors: readonly ProjectError[], root: string): ProjectError[] {
  return uniqueErrors(errors).map((error) => ({
    ...error,
    file: relativeToRoot(error.file, root),
  }));
}

function relativeToRoot(file: string, root: string): string {
  if (!isAbsolute(file)) return file;
  const path = relative(root, file).split(sep).join("/");
  return path.startsWith("..") ? file : path;
}

function uniqueErrors(errors: readonly ProjectError[]): ProjectError[] {
  const seen = new Set<string>();
  return errors.filter((error) => {
    const key = `${error.file}\0${error.line ?? ""}\0${error.column ?? ""}\0${error.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
