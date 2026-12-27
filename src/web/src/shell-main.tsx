import { bootApp } from "./app-boot";
import { warmDuckDb } from "./features/data/runtime";
import { buildPageRouter } from "./features/pages/page-router";
import type { BiacProjectModule } from "./project-module";
import "./fonts.css";
import "./styles.css";

/**
 * Loads the project's generated module from the same hashed assets directory
 * as this shell chunk. `project.js` is emitted by the project build; the
 * shell build never sees it, so the URL is kept as a runtime import.
 */
async function loadProject(): Promise<BiacProjectModule> {
  const url = new URL("./project.js", import.meta.url).href;
  const loaded = (await import(/* @vite-ignore */ url)) as {
    project: BiacProjectModule;
  };
  return loaded.project;
}

async function start(): Promise<void> {
  const project = await loadProject();
  const router = buildPageRouter(
    project.pages,
    project.config,
    project.navTree,
    undefined,
    undefined,
    undefined,
    { get: project.getLanguages, subscribe: project.subscribeLanguages },
    project.loadSearchDocuments,
    warmDuckDb,
  );
  bootApp(project.config.sources, router);
}

void start();
