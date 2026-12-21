import { pages, navTree, subscribePageUpdates } from "virtual:biac-pages";
import { config } from "virtual:biac-config";
import { getLanguages, subscribeLanguages } from "virtual:biac-languages";
import { installAgentBridge } from "./features/agent/agent-bridge";
import { pageControlHandlers } from "./features/agent/page-control-handlers";
import { consoleControlHandlers } from "./features/console/console-control-handlers";
import { themeHandlers } from "./features/agent/theme-handlers";
import {
  registerPageFilters,
  registerPageRouter,
} from "./features/agent/page-controls";
import { runQueryHandler } from "./features/agent/run-query-handler";
import { pageSourceClient } from "./features/editor/page-source-client";
import { hmrDataUpdates } from "./features/pages/data-updates";
import { buildPageRouter } from "./features/pages/page-router";
import { routeOfPathname } from "./features/pages/route-of-pathname";
import { sharedDuckDbService, warmDuckDb } from "./features/data/runtime";

// Only the dev server mounts the page-source endpoint, and only the dev
// server defines `import.meta.hot`; every build folds this to `undefined`
// whatever NODE_ENV says, so `?edit` is inert there.
const pageSource = import.meta.hot
  ? pageSourceClient((url, init) => fetch(url, init))
  : undefined;
const dataUpdates = import.meta.hot
  ? hmrDataUpdates(import.meta.hot)
  : undefined;
const uninstallAgentBridge = import.meta.hot
  ? installAgentBridge(import.meta.hot, {
      run_query: runQueryHandler(() => sharedDuckDbService(config.sources)),
      ...pageControlHandlers(),
      ...consoleControlHandlers(),
      ...themeHandlers(),
    })
  : undefined;
import.meta.hot?.dispose(() => uninstallAgentBridge?.());

// The query console is a dev-only route, and this fold is what keeps it out
// of every build: with `import.meta.hot` gone, no loader reaches the router
// and the page's module — with the editor and the table it renders — never
// enters a bundle.
const loadConsole = import.meta.hot
  ? () =>
      import("./features/console/console-page").then(
        (module) => module.ConsolePage,
      )
  : undefined;

// A dynamic import, so the search documents are their own chunk, fetched
// when a reader first focuses the sidebar's search box.
const loadSearchDocuments = () =>
  import("virtual:biac-search").then((module) => ({
    documentsFor: module.searchDocumentsFor,
    subscribe: module.subscribeSearchDocuments,
  }));

export const router = buildPageRouter(
  pages,
  config,
  navTree,
  undefined,
  pageSource,
  dataUpdates,
  { get: getLanguages, subscribe: subscribeLanguages },
  loadSearchDocuments,
  warmDuckDb,
  undefined,
  import.meta.hot ? registerPageFilters : undefined,
  loadConsole,
);

const uninstallPageRouter = import.meta.hot
  ? registerPageRouter({
      navigate: (route) => router.navigate({ to: route }),
      reload: () => window.location.reload(),
      currentRoute: () => routeOfPathname(router.state.location.pathname),
    })
  : undefined;
import.meta.hot?.dispose(() => uninstallPageRouter?.());

// A hot-swapped page re-runs the matched route's loader, which now resolves
// to the new module — the page re-renders in place, URL and app state kept.
subscribePageUpdates(() => void router.invalidate());

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
