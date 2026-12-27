import { compilePage } from "./compile-page.js";
import type {
  CompiledPage,
  Includes,
  ProjectConfig,
  QueryFiles,
  ResolvedTranslations,
} from "./types.js";

/** A project file source whose reads a cache hit must replay. */
interface FileSource {
  read(name: string): Promise<string | undefined>;
  list(): Promise<string[]>;
}

interface RecordedRead {
  readonly kind: "read";
  readonly name: string;
  readonly result: string | undefined;
}

interface RecordedList {
  readonly kind: "list";
  readonly result: readonly string[];
}

type RecordedOp = RecordedRead | RecordedList;

interface RecordedSources {
  readonly queries: RecordedOp[];
  readonly partials: RecordedOp[];
  readonly components: RecordedOp[];
}

/** Everything one page compile reads, for a cache lookup or a miss. */
export interface PageCompileSources {
  readonly markdown: string;
  readonly file: string;
  readonly config: ProjectConfig;
  readonly queryFiles: QueryFiles;
  readonly includes: Includes;
  readonly loadTranslations: () => Promise<ResolvedTranslations>;
}

/**
 * Dev-server page compile memo: a page whose source, config, translations
 * and the query/include files it actually read are unchanged returns the
 * previous {@link CompiledPage} without parsing MDX or highlighting fences.
 */
export interface PageCompileCache {
  compile(sources: PageCompileSources): Promise<CompiledPage>;
}

interface CacheEntry {
  readonly markdown: string;
  readonly config: ProjectConfig;
  readonly translations: ResolvedTranslations | undefined;
  readonly sources: RecordedSources;
  readonly page: CompiledPage;
}

interface TrackedCompile {
  readonly queryFiles: QueryFiles;
  readonly includes: Includes;
  readonly loadTranslations: () => Promise<ResolvedTranslations>;
  readonly sources: RecordedSources;
  translations(): ResolvedTranslations | undefined;
}

/**
 * A cache of compiled pages keyed by their source and the files they read.
 * A page edit recompiles that page; a sibling page whose inputs did not
 * change is served from the memo.
 *
 * @example
 * const cache = createPageCompileCache();
 * const first = await cache.compile(sources);
 * const again = await cache.compile(sources); // first === again
 */
export function createPageCompileCache(): PageCompileCache {
  const entries = new Map<string, CacheEntry>();
  return {
    async compile(input) {
      const hit = await cachedPage(entries.get(input.file), input);
      if (hit) return hit;
      const tracked = trackSources(input);
      const page = await runCompile(input, tracked);
      entries.set(input.file, entryFor(input, tracked, page));
      return page;
    },
  };
}

function runCompile(
  input: PageCompileSources,
  tracked: TrackedCompile,
): Promise<CompiledPage> {
  return compilePage(
    input.markdown,
    input.file,
    input.config.sqlTables,
    input.config.brand,
    tracked.queryFiles,
    tracked.loadTranslations,
    tracked.includes,
  );
}

function entryFor(
  input: PageCompileSources,
  tracked: TrackedCompile,
  page: CompiledPage,
): CacheEntry {
  return {
    markdown: input.markdown,
    config: input.config,
    translations: tracked.translations(),
    sources: tracked.sources,
    page,
  };
}

async function cachedPage(
  entry: CacheEntry | undefined,
  input: PageCompileSources,
): Promise<CompiledPage | undefined> {
  if (!entry) return;
  if (entry.markdown !== input.markdown || entry.config !== input.config)
    return;
  if (!(await translationsUnchanged(entry.translations, input))) return;
  if (!(await allOpsUnchanged(entry.sources, input))) return;
  return entry.page;
}

async function translationsUnchanged(
  used: ResolvedTranslations | undefined,
  input: PageCompileSources,
): Promise<boolean> {
  if (used === undefined) return true;
  return (await input.loadTranslations()) === used;
}

async function allOpsUnchanged(
  sources: RecordedSources,
  input: PageCompileSources,
): Promise<boolean> {
  return (
    (await opsUnchanged(sources.queries, input.queryFiles)) &&
    (await opsUnchanged(sources.partials, input.includes.partials)) &&
    (await opsUnchanged(sources.components, input.includes.components))
  );
}

async function opsUnchanged(
  ops: readonly RecordedOp[],
  files: FileSource,
): Promise<boolean> {
  for (const op of ops) {
    if (!(await opUnchanged(op, files))) return false;
  }
  return true;
}

async function opUnchanged(
  op: RecordedOp,
  files: FileSource,
): Promise<boolean> {
  if (op.kind === "read") return (await files.read(op.name)) === op.result;
  const result = await files.list();
  return (
    result.length === op.result.length &&
    result.every((name, index) => name === op.result[index])
  );
}

function trackSources(input: PageCompileSources): TrackedCompile {
  const sources: RecordedSources = {
    queries: [],
    partials: [],
    components: [],
  };
  let readTranslations: ResolvedTranslations | undefined;
  const includes: Includes = {
    partials: trackFiles(input.includes.partials, sources.partials),
    components: trackFiles(input.includes.components, sources.components),
  };
  return {
    queryFiles: trackFiles(input.queryFiles, sources.queries),
    includes,
    async loadTranslations() {
      readTranslations = await input.loadTranslations();
      return readTranslations;
    },
    translations: () => readTranslations,
    sources,
  };
}

function trackFiles<T extends FileSource>(files: T, ops: RecordedOp[]): T {
  return {
    read: async (name: string) => {
      const result = await files.read(name);
      ops.push({ kind: "read", name, result });
      return result;
    },
    list: async () => {
      const result = await files.list();
      ops.push({ kind: "list", result: [...result] });
      return result;
    },
  } as T;
}
