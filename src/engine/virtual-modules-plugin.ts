import { join } from "node:path";
import type { Plugin } from "vite";
import { configModuleSource, VIRTUAL_CONFIG_ID } from "./config-module.js";
import {
  languagesModuleSource,
  VIRTUAL_LANGUAGES_ID,
} from "./languages-module.js";
import {
  checkedManifestSource,
  VIRTUAL_PAGE_PREFIX,
} from "./manifest-module.js";
import { isInsidePages, type ProjectPaths } from "./project-paths.js";
import type { ProjectContext } from "./project-context.js";
import type { QuerySnapshotStore } from "./query-snapshots.js";
import {
  createSearchDocumentsCache,
  projectSearchDocuments,
  searchModuleSource,
  VIRTUAL_SEARCH_ID,
} from "./search-module.js";
import {
  translationsModuleSource,
  VIRTUAL_TRANSLATIONS_ID,
} from "./translations-module.js";
import {
  RESOLVED_CONFIG_ID,
  RESOLVED_LANGUAGES_ID,
  RESOLVED_MANIFEST_ID,
  RESOLVED_SEARCH_ID,
  RESOLVED_TRANSLATIONS_ID,
  VIRTUAL_MANIFEST_ID,
} from "./virtual-ids.js";

/**
 * Resolves and loads the five `virtual:biac-*` modules the SPA imports, plus
 * one module per `pages/` file. Each module's source is generated from the
 * memoized project context, so a config or translations edit drops the memo
 * and the next load emits the new source.
 *
 * @example
 * // in pagesPlugin: virtualModulesPlugin(context)
 */
export function virtualModulesPlugin(
  context: ProjectContext,
  snapshots?: QuerySnapshotStore,
): Plugin {
  const { paths, getConfig, getTranslations } = context;
  const searchCache = createSearchDocumentsCache();
  return {
    name: "biac:pages:virtual-modules",
    resolveId(id) {
      if (id === VIRTUAL_MANIFEST_ID) return RESOLVED_MANIFEST_ID;
      if (id === VIRTUAL_CONFIG_ID) return RESOLVED_CONFIG_ID;
      if (id === VIRTUAL_TRANSLATIONS_ID) return RESOLVED_TRANSLATIONS_ID;
      if (id === VIRTUAL_LANGUAGES_ID) return RESOLVED_LANGUAGES_ID;
      if (id === VIRTUAL_SEARCH_ID) return RESOLVED_SEARCH_ID;
      return resolvePageId(id, paths);
    },
    async load(id) {
      if (id === RESOLVED_CONFIG_ID) {
        return configModuleSource(await getConfig());
      }
      if (id === RESOLVED_TRANSLATIONS_ID) {
        return translationsModuleSource(await getTranslations());
      }
      if (id === RESOLVED_LANGUAGES_ID) {
        // A broken translations.yaml offers no languages rather than
        // failing the shell: each page that reads the file shows its
        // located error, and fixing the file hot-updates the list back.
        const languages = await getTranslations().then(
          (resolved) => resolved.languages,
          () => [],
        );
        return languagesModuleSource(languages);
      }
      if (id === RESOLVED_SEARCH_ID) {
        // A broken translations.yaml indexes translated text as nothing,
        // as the language menu then offers nothing.
        const translations = await getTranslations().catch(() => undefined);
        return searchModuleSource(
          projectSearchDocuments(
            paths.root,
            translations,
            searchCache,
            context.pages(),
          ),
        );
      }
      if (id !== RESOLVED_MANIFEST_ID) return;
      const { directories, sqlTables } = await getConfig();
      const source = checkedManifestSource(
        paths.root,
        directories,
        paths.configFile,
        sqlTables,
        context.pages(),
        context.scanCache,
        new Set(snapshots?.files() ?? []),
      );
      context.rememberManifest(source);
      return source;
    },
  };
}

/** The file a `virtual:biac-page/<path>` id names, and only inside `pages/`. */
function resolvePageId(
  id: string,
  paths: ProjectPaths,
): string | null | undefined {
  if (!id.startsWith(VIRTUAL_PAGE_PREFIX)) return;
  const file = join(paths.root, id.slice(VIRTUAL_PAGE_PREFIX.length));
  if (!isInsidePages(file, paths)) return null;
  return file;
}
