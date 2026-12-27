import { readFileSync } from "node:fs";
import { join } from "node:path";
import { VFile } from "vfile";
import { discoverPages } from "./discover-pages.js";
import { hotStoreSource } from "./hot-store-source.js";
import { pageNavName } from "./nav-tree.js";
import { pageFrontmatter, parseFrontmatterBlock } from "./page-frontmatter.js";
import { pageSearchFields } from "./page-search-frontmatter.js";
import { pageProse, proseText, type PageProse } from "./page-search-text.js";
import type {
  DiscoveredPageEntry,
  ResolvedTranslations,
  PageSearchDocument,
  SearchDocumentSets,
  TranslationMap,
} from "./types.js";

/** The module the sidebar's search box imports its documents from. */
export const VIRTUAL_SEARCH_ID = "virtual:biac-search";

// The key of the one document set a project without declared languages has.
const UNTRANSLATED = "";

/** A page's search fields, its prose parsed once for every language. */
export interface SearchablePage {
  readonly id: string;
  readonly title: string;
  readonly keywords: string;
  readonly prose: PageProse;
}

/**
 * Source of `virtual:biac-search`: the searchable pages in each declared
 * language, as a store — `searchDocumentsFor(language)` gives the
 * language's set (the first declared language's for one not declared, the
 * untranslated set without any) and `subscribeSearchDocuments` hears of a
 * hot update. The browser builds the index from them on the box's first
 * focus, so the term options live in one place and the module stays plain
 * data. In dev the module hot-updates itself ({@link hotStoreSource}), so a
 * saved page reaches an open search box without a reload.
 *
 * @example
 * searchModuleSource({ languages: [], byLanguage: { "": [{ id: "/", title: "Home", text: "Hi", keywords: "" }] } });
 * // → 'const store = …;\nObject.assign(store, {"languages":[],"byLanguage":{"":[…]}});\n…'
 */
export function searchModuleSource(sets: SearchDocumentSets): string {
  return [
    ...hotStoreSource({ ...sets }, "subscribeSearchDocuments"),
    "export function searchDocumentsFor(language) {",
    // `hasOwn`, not `in`: a language read from a URL may be "constructor".
    "  if (Object.hasOwn(store.byLanguage, language)) return store.byLanguage[language];",
    `  return store.byLanguage[store.languages[0] ?? ${JSON.stringify(UNTRANSLATED)}] ?? [];`,
    "}",
    "",
  ].join("\n");
}

/**
 * Every page under `projectRoot`'s `pages/` as search documents in each
 * language `resolved` declares (one untranslated set when it is
 * undefined). Pages with `index: false` are left out; one deleted mid-edit
 * is skipped, as the manifest skips it.
 *
 * @example
 * projectSearchDocuments("/site", undefined);
 * // → { languages: [], byLanguage: { "": [{ id: "/", title: "Home", … }] } }
 */
export function projectSearchDocuments(
  projectRoot: string,
  resolved: ResolvedTranslations | undefined,
  cache: SearchDocumentsCache = createSearchDocumentsCache(),
  entries?: readonly DiscoveredPageEntry[],
): SearchDocumentSets {
  return cache.search(projectRoot, resolved, entries);
}

interface CachedPage {
  readonly markdown: string;
  readonly page: SearchablePage | undefined;
}

/** A per-project page → parsed search fields memo for dev re-indexing. */
export interface SearchDocumentsCache {
  search(
    projectRoot: string,
    resolved: ResolvedTranslations | undefined,
    entries?: readonly DiscoveredPageEntry[],
  ): SearchDocumentSets;
}

/**
 * Search documents with each page's prose parsed once and reused until its
 * markdown changes; a page edit re-parses only that page.
 *
 * @example
 * const cache = createSearchDocumentsCache();
 * projectSearchDocuments(root, undefined, cache);
 * projectSearchDocuments(root, undefined, cache); // no page parsed again
 */
export function createSearchDocumentsCache(
  readProse: (body: string) => PageProse = bodyProse,
): SearchDocumentsCache {
  const byProject = new Map<string, Map<string, CachedPage>>();
  return {
    search: (projectRoot, resolved, entries) =>
      searchWithCache(byProject, projectRoot, resolved, entries, readProse),
  };
}

function searchWithCache(
  byProject: Map<string, Map<string, CachedPage>>,
  projectRoot: string,
  resolved: ResolvedTranslations | undefined,
  entries: readonly DiscoveredPageEntry[] | undefined,
  readProse: (body: string) => PageProse,
): SearchDocumentSets {
  const cache = projectCache(byProject, projectRoot);
  const seen = new Set<string>();
  const pages = (entries ?? discoverPages(projectRoot)).flatMap((entry) => {
    const path = join(projectRoot, entry.file);
    seen.add(path);
    const markdown = readPageSource(path);
    if (markdown === undefined) return [];
    const page = cachedSearchablePage(cache, path, entry, markdown, readProse);
    return page ? [page] : [];
  });
  for (const path of cache.keys()) if (!seen.has(path)) cache.delete(path);
  return searchDocumentSets(pages, resolved);
}

function projectCache(
  byProject: Map<string, Map<string, CachedPage>>,
  projectRoot: string,
): Map<string, CachedPage> {
  const existing = byProject.get(projectRoot);
  if (existing) return existing;
  const cache = new Map<string, CachedPage>();
  byProject.set(projectRoot, cache);
  return cache;
}

function cachedSearchablePage(
  cache: Map<string, CachedPage>,
  path: string,
  entry: DiscoveredPageEntry,
  markdown: string,
  readProse: (body: string) => PageProse,
): SearchablePage | undefined {
  const cached = cache.get(path);
  if (cached?.markdown === markdown) return cached.page;
  const page = searchablePage(entry, markdown, readProse);
  cache.set(path, { markdown, page });
  return page;
}

/**
 * `pages` resolved once per language `resolved` declares, or once with no
 * translations when it is undefined.
 *
 * @example
 * searchDocumentSets(pages, { languages: ["en"], byLanguage: { en: {} } });
 * // → { languages: ["en"], byLanguage: { en: [{ id: "/", … }] } }
 */
export function searchDocumentSets(
  pages: readonly SearchablePage[],
  resolved: ResolvedTranslations | undefined,
): SearchDocumentSets {
  const languages = resolved?.languages ?? [];
  const keys = languages.length > 0 ? languages : [UNTRANSLATED];
  const byLanguage = Object.fromEntries(
    keys.map((language) => {
      const translations = resolved?.byLanguage[language] ?? {};
      return [
        language,
        pages.map((page) => searchDocumentIn(page, translations)),
      ];
    }),
  );
  return { languages, byLanguage };
}

/**
 * One page's search fields, named as its sidebar link is; undefined when
 * its front-matter sets `index: false`.
 *
 * @example
 * searchablePage({ route: "/a", file: "pages/a.md", isIndex: false }, "# A\n");
 * // → { id: "/a", title: "A", keywords: "", prose: ["A"] }
 */
export function searchablePage(
  entry: DiscoveredPageEntry,
  markdown: string,
  readProse: (body: string) => PageProse = bodyProse,
): SearchablePage | undefined {
  const file = new VFile({ path: entry.file, value: markdown });
  parseFrontmatterBlock(file, { strip: true });
  const { indexed, keywords } = pageSearchFields(pageFrontmatter(file));
  if (!indexed) return;
  const prose = readProse(String(file.value));
  return { id: entry.route, title: pageNavName(entry), keywords, prose };
}

/**
 * `page` as the document the browser indexes, its text in `translations`.
 *
 * @example
 * searchDocumentIn({ id: "/", title: "Home", keywords: "", prose: [{ key: "t" }] }, { t: "Hi" });
 * // → { id: "/", title: "Home", text: "Hi", keywords: "" }
 */
export function searchDocumentIn(
  page: SearchablePage,
  translations: TranslationMap,
): PageSearchDocument {
  const { id, title, keywords, prose } = page;
  return { id, title, text: proseText(prose, translations), keywords };
}

// A page mid-edit whose MDX does not parse shows its compile error on its
// own route; search keeps finding it by name and keywords meanwhile rather
// than failing for every page. The MDX parser throws syntax errors as
// vfile-message `VFileMessage`s, which carry a `ruleId`; anything else is
// a bug and propagates.
function bodyProse(body: string): PageProse {
  try {
    return pageProse(body);
  } catch (error) {
    if (error instanceof Error && "ruleId" in error) return [];
    throw error;
  }
}

function readPageSource(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
}
