import type {
  DevEnvironment,
  EnvironmentModuleNode,
  NormalizedHotChannel,
  Plugin,
} from "vite";
import { refreshDataFile } from "./data-file-refresh.js";
import {
  DATA_UPDATE_EVENT,
  dataUpdateFor,
  type DataUpdate,
} from "./data-update.js";
import { classifyHotUpdate } from "./hot-update-decision.js";
import { manifestChanged } from "./manifest-module.js";
import type { ProjectContext } from "./project-context.js";
import { statFile } from "./stat-file.js";
import {
  RESOLVED_LANGUAGES_ID,
  RESOLVED_MANIFEST_ID,
  RESOLVED_SEARCH_ID,
  RESOLVED_TRANSLATIONS_ID,
} from "./virtual-ids.js";

/**
 * Turns one watched-file change into vite's response. The classifier decides
 * what kind of change it is; this plugin owns how each kind is answered — a
 * full reload for a project file, the generated modules for a translations
 * edit, a `biac:data-update` event for a data file, and the search documents
 * plus maybe the manifest for a page.
 *
 * @example
 * // in pagesPlugin: hotUpdatePlugin(context)
 */
export function hotUpdatePlugin(context: ProjectContext): Plugin {
  const { paths, getConfig } = context;
  // Watched data/ file → the mtime last pushed for it, so chokidar's
  // repeated events for one write push a single update.
  const sentDataVersions = new Map<string, number>();
  // Vite has one HMR channel, not one per page: every open page gets the
  // update and drops paths its queries do not read.
  const pushDataUpdate = async (
    hot: NormalizedHotChannel,
    file: string,
  ): Promise<DataUpdate | null> => {
    const update = dataUpdateFor(
      file,
      paths.dataDir,
      sentDataVersions.get(file),
      (await getConfig()).interpreters,
    );
    if (!update) return null;
    sentDataVersions.set(file, update.version);
    hot.send(DATA_UPDATE_EVENT, update);
    return update;
  };
  // A data change refreshes open pages in place. The line it logs names the
  // served path rather than the watched file — the target a loader generates
  // for its own source — and is the acknowledgment a writer waits on.
  const refreshWatchedDataFile = (
    environment: DevEnvironment,
    file: string,
  ): Promise<DataUpdate | null> =>
    refreshDataFile({
      push: () => pushDataUpdate(environment.hot, file),
      version: () => statFile(file)?.mtimeMs,
      announce: ({ path: served }) =>
        environment.logger.info(`data update ${served}`, { timestamp: true }),
    });
  // The pages that read the file watch it, so vite re-transforms them; the
  // translations, languages and search modules are not files, so they are
  // invalidated here and go out with them — each page's re-import then
  // fetches its new text, and the languages and search modules accept
  // themselves.
  const hotUpdateTranslations = (
    environment: DevEnvironment,
    modules: EnvironmentModuleNode[],
  ): EnvironmentModuleNode[] => {
    context.dropTranslationsMemo();
    const graph = environment.moduleGraph;
    const generated = [
      RESOLVED_TRANSLATIONS_ID,
      RESOLVED_LANGUAGES_ID,
      RESOLVED_SEARCH_ID,
    ]
      .map((id) => graph.getModuleById(id))
      .filter((mod) => mod !== undefined);
    generated.forEach((mod) => graph.invalidateModule(mod));
    return [...modules, ...generated];
  };
  // A page change invalidates the search documents and, when it alters what
  // the manifest would serve, the manifest itself — which no importer
  // accepts, so propagation dead-ends into a full reload and the route tree
  // rebuilds.
  const updatedPageModules = async (
    environment: DevEnvironment,
    modules: EnvironmentModuleNode[],
  ): Promise<EnvironmentModuleNode[]> => {
    const graph = environment.moduleGraph;
    const updated = [...modules, ...invalidatedSearchModule(graph)];
    if (
      !(await manifestChanged(
        paths.root,
        getConfig,
        context.servedManifest(),
        context.scanCache,
      ))
    )
      return updated;
    const manifest = graph.getModuleById(RESOLVED_MANIFEST_ID);
    if (!manifest) return updated;
    graph.invalidateModule(manifest);
    return [...updated, manifest];
  };
  return {
    name: "biac:pages:hot-update",
    async hotUpdate({ file, modules, type }) {
      const outcome = classifyHotUpdate({
        file,
        changeType: type,
        environmentName: this.environment.name,
        paths,
      });
      if (outcome === "project-file-reload") {
        context.reloadProjectFiles(this.environment, file);
        return [];
      }
      if (outcome === "translations-update")
        return hotUpdateTranslations(this.environment, modules);
      if (outcome === "data-file") {
        const update = await refreshWatchedDataFile(this.environment, file);
        return update ? [] : undefined;
      }
      if (outcome === "page-file")
        return updatedPageModules(this.environment, modules);
    },
  };
}

/**
 * The search documents carry every page's text and search front-matter,
 * so any page event — a save, an added or removed page — invalidates them.
 * The module accepts itself, so an open search box re-reads them in place.
 * Empty until a reader's first focus imports the module.
 */
function invalidatedSearchModule(
  graph: DevEnvironment["moduleGraph"],
): EnvironmentModuleNode[] {
  const search = graph.getModuleById(RESOLVED_SEARCH_ID);
  if (!search) return [];
  graph.invalidateModule(search);
  return [search];
}
