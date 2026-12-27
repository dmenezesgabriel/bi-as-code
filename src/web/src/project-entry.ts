import { pages, navTree, subscribePageUpdates } from "virtual:biac-pages";
import { config } from "virtual:biac-config";
import { getLanguages, subscribeLanguages } from "virtual:biac-languages";
import type { BiacProjectModule } from "./project-module";

/**
 * The per-project entry the prebuilt shell loads as `./project.js`. It is the
 * only module in the project build that names the `virtual:biac-*` modules;
 * the pages stay lazy chunks the manifest imports when a route needs them.
 */
export const project: BiacProjectModule = {
  pages,
  navTree,
  subscribePageUpdates,
  config,
  getLanguages,
  subscribeLanguages,
  loadSearchDocuments: async () => {
    const module = await import("virtual:biac-search");
    return {
      documentsFor: module.searchDocumentsFor,
      subscribe: module.subscribeSearchDocuments,
    };
  },
};
