import {
  isComponentFile,
  isDataFile,
  isPageFile,
  isPartialFile,
  type ProjectPaths,
} from "./project-paths.js";

/** What a watcher event asks the page pipeline to do. */
export type HotUpdateOutcome =
  | "project-file-reload"
  | "translations-update"
  | "data-file"
  | "page-file"
  | "ignore";

/** One watcher event, as vite reports it to the `hotUpdate` hook. */
export interface HotUpdateChange {
  readonly file: string;
  readonly changeType: "create" | "update" | "delete";
  readonly environmentName: string;
  readonly paths: ProjectPaths;
}

/**
 * The outcome of one watched-file change. Order matters: the config reloads
 * before anything else so an edit that fixes a failed config load drops that
 * memo, and a created or deleted `translations.yaml` reloads where an edit
 * hot-updates. Only the client environment carries a data push — vite runs
 * the hook once per environment.
 *
 * @example
 * classifyHotUpdate({ file: "/site/pages/a.md", changeType: "update", environmentName: "client", paths });
 * // → "page-file"
 */
export function classifyHotUpdate(change: HotUpdateChange): HotUpdateOutcome {
  const { file, changeType, environmentName, paths } = change;
  if (file === paths.configFile) return "project-file-reload";
  if (file === paths.translationsFile) return translationsOutcome(changeType);
  if (isPartialFile(file, paths) || isComponentFile(file, paths))
    return includeOutcome(changeType);
  if (environmentName === "client" && isDataFile(file, paths))
    return "data-file";
  if (isPageFile(file, paths)) return "page-file";
  return "ignore";
}

/**
 * A created include — a fragment or a component — reloads: the pages it
 * repairs failed to compile, so they never read it and vite has no edge to
 * follow. An edit or a delete reaches the pages that inlined the file through
 * that edge already, so this plugin stays out of the way.
 */
function includeOutcome(
  changeType: HotUpdateChange["changeType"],
): HotUpdateOutcome {
  return changeType === "create" ? "project-file-reload" : "ignore";
}

/** A created or deleted translations file changes which keys exist for every page. */
function translationsOutcome(
  changeType: HotUpdateChange["changeType"],
): HotUpdateOutcome {
  if (changeType === "update") return "translations-update";
  return "project-file-reload";
}
