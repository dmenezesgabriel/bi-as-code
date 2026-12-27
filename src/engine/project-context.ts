import type { ResolvedConfig, DevEnvironment } from "vite";
import { loadBiacConfig } from "./biac-config.js";
import { discoverPages } from "./discover-pages.js";
import {
  fileText,
  recheckAfterWatcherThrottle,
} from "./missed-write-recheck.js";
import {
  createPagePipelineJournal,
  type PagePipelineJournal,
} from "./page-pipeline-journal.js";
import { isPageFile, type ProjectPaths } from "./project-paths.js";
import { createPageScanCache, type PageScanCache } from "./page-scan-cache.js";
import { loadProjectTranslations } from "./resolve-translations.js";
import type {
  DiscoveredPageEntry,
  ProjectConfig,
  ResolvedTranslations,
} from "./types.js";
import {
  RESOLVED_CONFIG_ID,
  RESOLVED_LANGUAGES_ID,
  RESOLVED_MANIFEST_ID,
  RESOLVED_SEARCH_ID,
} from "./virtual-ids.js";

/**
 * The state every sub-plugin of the page pipeline shares: the project's
 * paths, its memoized config and translations, the command vite resolved,
 * the manifest source last served, and the one full-reload path a project
 * file edit takes.
 */
export interface ProjectContext {
  readonly paths: ProjectPaths;
  readonly journal: PagePipelineJournal;
  getConfig(): Promise<ProjectConfig>;
  getTranslations(): Promise<ResolvedTranslations>;
  /** Pages under `pages/`, discovered once per build and fresh on each dev read. */
  pages(): DiscoveredPageEntry[];
  /** Per-file page scan caches reused across dev reads. */
  readonly scanCache: PageScanCache;
  isDevServer(): boolean;
  recordCommand(command: ResolvedConfig["command"]): void;
  servedManifest(): string | undefined;
  rememberManifest(source: string): void;
  dropTranslationsMemo(): void;
  reloadProjectFiles(environment: DevEnvironment, file: string): void;
}

/**
 * The pipeline's shared state for one project root. Two calls never share a
 * memo, so two servers over the same root cannot serve each other's config.
 *
 * @example
 * const context = projectContext(projectPaths("/site"));
 * await context.getConfig(); // parsed once, then served from the memo
 */
export function projectContext(
  paths: ProjectPaths,
  journal: PagePipelineJournal = createPagePipelineJournal(),
): ProjectContext {
  // Resolving runs i18next over every language, so — like the config — the
  // result is memoized and dropped when the watcher reports an edit.
  let translationsPromise: Promise<ResolvedTranslations> | undefined;
  // `loadBiacConfig` re-evaluates the file through vite's module runner on
  // every call, so the resolved config is memoized for the same reason.
  let configPromise: Promise<ProjectConfig> | undefined;
  let pagesMemo: DiscoveredPageEntry[] | undefined;
  let devServer = false;
  const scanCache = createPageScanCache();
  // The manifest last handed to vite — a page change that regenerates the
  // same source is content-only and must not invalidate it.
  let servedManifestSource: string | undefined;

  const getConfig = () => (configPromise ??= loadBiacConfig(paths.root));
  const getTranslations = () =>
    (translationsPromise ??= loadProjectTranslations(paths.root));
  const discoverCounted = () => {
    journal.counts.pageDiscoveries += 1;
    return discoverPages(paths.root, scanCache.pages);
  };
  // A build discovers once and every plugin shares that list; the dev server
  // never memoizes it so a page created or removed mid-edit appears at once.
  const pages = (): DiscoveredPageEntry[] => {
    if (devServer) return discoverCounted();
    if (pagesMemo === undefined) pagesMemo = discoverCounted();
    return pagesMemo;
  };
  const dropMemos = () => {
    configPromise = undefined;
    translationsPromise = undefined;
    pagesMemo = undefined;
  };

  // A config edit changes index.html and every route, so the page reloads in
  // full — sent here rather than left to vite's propagation, which stops
  // without a reload at a module it never analyzed: the config module after
  // a failed load, so fixing a typo would leave the error on screen. Creating
  // or deleting translations.yaml reloads the same way: it changes which
  // `$translations` keys exist for every page, and a page watches the file
  // only while it exists.
  function reloadProjectFiles(environment: DevEnvironment, file: string): void {
    dropMemos();
    invalidateProjectModules(environment, paths);
    if (environment.name !== "client") return;
    // A second write inside the watcher's throttle window (a save, then a
    // formatter) never reaches `hotUpdate`; without this the memo above would
    // keep serving the first write until the file was saved again.
    recheckAfterWatcherThrottle(
      () => fileText(file),
      () => reloadProjectFiles(environment, file),
    );
    environment.logger.info(`page reload ${file}`, { timestamp: true });
    environment.hot.send({ type: "full-reload" });
  }

  return {
    paths,
    journal,
    getConfig,
    getTranslations,
    pages,
    scanCache,
    isDevServer: () => devServer,
    recordCommand: (command) => {
      devServer = command === "serve";
    },
    servedManifest: () => servedManifestSource,
    rememberManifest: (source) => {
      servedManifestSource = source;
    },
    dropTranslationsMemo: () => {
      translationsPromise = undefined;
    },
    reloadProjectFiles,
  };
}

/**
 * Everything a project file edit must re-run: the config module, the
 * manifest's `directories` titles, the languages and search documents, and —
 * because `sql:` collisions and a page brand's contrast are checked at
 * compile time — every cached page transform.
 */
function invalidateProjectModules(
  environment: DevEnvironment,
  paths: ProjectPaths,
): void {
  const graph = environment.moduleGraph;
  const stalePages = [...graph.idToModuleMap.values()].filter(
    (mod) => mod.id && isPageFile(mod.id, paths),
  );
  const generated = [
    RESOLVED_CONFIG_ID,
    RESOLVED_MANIFEST_ID,
    RESOLVED_LANGUAGES_ID,
    RESOLVED_SEARCH_ID,
  ]
    .map((id) => graph.getModuleById(id))
    .filter((mod) => mod !== undefined);
  for (const mod of [...generated, ...stalePages]) {
    graph.invalidateModule(mod);
  }
}
