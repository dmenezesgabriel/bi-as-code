import { redactedUrl } from "../contract/redacted-url.js";
import { dataMediaType } from "./data-media-type.js";
import { listFilesUnder, readFileUnder } from "./disk-files.js";
import { discoverPages } from "./discover-pages.js";
import type { ProjectContext } from "./project-context.js";
import type {
  SourceCatalog,
  SourceKind,
  TableCatalogEntry,
} from "./project-catalog-types.js";
import type {
  DiscoveredPageEntry,
  ProjectConfig,
  SqlTableMap,
} from "./types.js";

const DATA_PREFIX = "data/";
const TEXT_DATA_MEDIA_TYPES = new Set([
  "application/json",
  "application/geo+json",
  "image/svg+xml",
]);

interface SourceCandidate {
  kind: "source";
  name: string;
  url: string;
}

interface TableCandidate extends TableCatalogEntry {
  kind: "table";
}

interface FileCandidate {
  kind: "file";
  name: string;
}

type SourceMatch = SourceCandidate | TableCandidate | FileCandidate;

/**
 * Lists declared sources, config and page `sql:` tables, and every `data/`
 * file as project-relative paths.
 *
 * @example
 * await listProjectSources(projectContext(projectPaths("/site")));
 * // → { sources: [{ name: "warehouse", url: "data/warehouse.duckdb" }], … }
 */
export async function listProjectSources(
  context: ProjectContext,
): Promise<SourceCatalog> {
  const config = await context.getConfig();
  return {
    sources: Object.entries(config.sources)
      .map(([name, source]) => ({ name, url: redactedUrl(source.url) }))
      .sort(compareNamed),
    tables: tableCatalog(config.sqlTables, discoverPages(context.paths.root)),
    files: await dataFileNames(context),
  };
}

/**
 * Reads a source or table definition as JSON text, or a text `data/` file as
 * UTF-8; `kind` and `page` disambiguate names that collide.
 *
 * @example
 * await readProjectSource(context, "data/orders.csv"); // → "region,n\nwest,2\n"
 */
export async function readProjectSource(
  context: ProjectContext,
  name: string,
  kind?: SourceKind,
  page?: string,
): Promise<string> {
  const config = await context.getConfig();
  const candidates = await sourceCandidates(config, context);
  const match = selectSourceCandidate(name, kind, page, candidates);
  return readSourceValue(match, context);
}

/**
 * Config and page `sql:` tables as sorted catalog rows.
 *
 * @example
 * tableCatalog({ orders: "data/orders.csv" }, discoverPages("/site"));
 * // → [{ name: "orders", source: "data/orders.csv", scope: "config" }]
 */
export function tableCatalog(
  configTables: SqlTableMap,
  pages: readonly DiscoveredPageEntry[],
): TableCatalogEntry[] {
  const configRows = Object.entries(configTables).map(([name, source]) => ({
    name,
    source,
    scope: "config" as const,
  }));
  const pageRows = pages.flatMap((entry) =>
    Object.entries(entry.sqlTables ?? {}).map(([name, source]) => ({
      name,
      source,
      scope: "page" as const,
      page: entry.route,
    })),
  );
  return [...configRows, ...pageRows].sort(compareTables);
}

function compareTables(a: TableCatalogEntry, b: TableCatalogEntry): number {
  if (a.name !== b.name) return compareText(a.name, b.name);
  if (a.scope !== b.scope) return a.scope === "config" ? -1 : 1;
  return compareText(a.page ?? "", b.page ?? "");
}

function compareNamed(a: { name: string }, b: { name: string }): number {
  return compareText(a.name, b.name);
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

async function dataFileNames(context: ProjectContext): Promise<string[]> {
  const files = await listFilesUnder(context.paths.dataDir);
  return files.map((file) => `${DATA_PREFIX}${file}`);
}

async function sourceCandidates(
  config: ProjectConfig,
  context: ProjectContext,
): Promise<SourceMatch[]> {
  const sources = Object.entries(config.sources).map(([name, source]) => ({
    kind: "source" as const,
    name,
    url: redactedUrl(source.url),
  }));
  const tables = tableCatalog(
    config.sqlTables,
    discoverPages(context.paths.root),
  ).map((table) => ({ kind: "table" as const, ...table }));
  const files = (await dataFileNames(context)).map((name) => ({
    kind: "file" as const,
    name,
  }));
  return [...sources, ...tables, ...files];
}

function selectSourceCandidate(
  name: string,
  kind: SourceKind | undefined,
  page: string | undefined,
  candidates: readonly SourceMatch[],
): SourceMatch {
  const named = candidates.filter((candidate) => candidate.name === name);
  if (named.length === 0) throw unknownSource(name, kind);
  const byKind =
    kind === undefined
      ? named
      : named.filter((candidate) => candidate.kind === kind);
  if (byKind.length === 0) throw unknownSource(name, kind);
  const matching = narrowByPage(byKind, page);
  if (matching.length === 0) throw unknownTableOnPage(name, page!);
  if (matching.length > 1) throw ambiguousSource(name, matching);
  return matching[0]!;
}

function narrowByPage(
  candidates: readonly SourceMatch[],
  page: string | undefined,
): readonly SourceMatch[] {
  if (page === undefined) return candidates;
  const pageTables = candidates.filter(
    (candidate) => candidate.kind === "table" && candidate.page !== undefined,
  );
  if (pageTables.length === 0) return candidates;
  return candidates.filter(
    (candidate) =>
      candidate.kind !== "table" ||
      candidate.page === undefined ||
      candidate.page === page,
  );
}

async function readSourceValue(
  match: SourceMatch,
  context: ProjectContext,
): Promise<string> {
  if (match.kind === "source") return sourceDefinition(match);
  if (match.kind === "table") return tableDefinition(match);
  return readDataFileText(context, match.name);
}

function sourceDefinition(source: SourceCandidate): string {
  return JSON.stringify(
    { kind: "source", name: source.name, url: source.url },
    null,
    2,
  );
}

function tableDefinition(table: TableCandidate): string {
  const definition = {
    kind: "table",
    name: table.name,
    source: table.source,
    scope: table.scope,
    ...(table.page === undefined ? {} : { page: table.page }),
  };
  return JSON.stringify(definition, null, 2);
}

async function readDataFileText(
  context: ProjectContext,
  name: string,
): Promise<string> {
  const mediaType = dataMediaType(name);
  if (!isTextMediaType(mediaType)) throw binaryDataFile(name, mediaType);
  const relative = name.slice(DATA_PREFIX.length);
  const text = await readFileUnder(context.paths.dataDir, relative);
  if (text === undefined) throw unreadableDataFile(name);
  return text;
}

function isTextMediaType(mediaType: string): boolean {
  return mediaType.startsWith("text/") || TEXT_DATA_MEDIA_TYPES.has(mediaType);
}

function unknownSource(name: string, kind: SourceKind | undefined): Error {
  if (kind !== undefined) {
    return new Error(
      `Unknown ${kind} ${JSON.stringify(name)}. Expected a ${kind} name from list_sources.`,
    );
  }
  return new Error(
    `Unknown source ${JSON.stringify(name)}. Expected a name from list_sources, optionally with kind "source", "table" or "file".`,
  );
}

function unknownTableOnPage(name: string, page: string): Error {
  return new Error(
    `Unknown table ${JSON.stringify(name)} on page ${JSON.stringify(page)}. Expected a table name and page route from list_sources.`,
  );
}

function ambiguousSource(
  name: string,
  candidates: readonly SourceMatch[],
): Error {
  const where = candidates.map(describeSourceMatch).join(" and ");
  const pageTables =
    candidates.every((candidate) => candidate.kind === "table") &&
    candidates.some(
      (candidate) => candidate.kind === "table" && candidate.page !== undefined,
    );
  const advice = pageTables
    ? "Pass page with the route to choose one."
    : 'Pass kind ("source", "table" or "file") to choose one.';
  return new Error(
    `Ambiguous source ${JSON.stringify(name)}: matches ${where}. ${advice}`,
  );
}

function describeSourceMatch(match: SourceMatch): string {
  if (match.kind === "source") return `source (${match.url})`;
  if (match.kind === "file") return `file (${match.name})`;
  if (match.scope === "config") return "table (biac.config.ts)";
  return `table (${match.page})`;
}

function binaryDataFile(name: string, mediaType: string): Error {
  return new Error(
    `Cannot read data file ${JSON.stringify(name)} as text: media type ${mediaType}. Expected a text data file (.csv, .tsv, .json, .geojson, .svg).`,
  );
}

function unreadableDataFile(name: string): Error {
  return new Error(
    `Data file ${JSON.stringify(name)} could not be read. Expected a file from list_sources.`,
  );
}
