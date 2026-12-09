// Types the page manifest module served by the engine's vite plugin —
// `virtual:` ids have no real file for tsc to resolve, so the module's
// runtime surface is declared here over the wire contract
// (`src/contract/manifest.ts`). The manifest regenerates on page
// add/remove/rename and on nav front-matter edits
// (`title`/`sidebar_position`/`icon` feed `navTree`) and chrome ones
// (`sidebar`/`header` ride on the entry); any other page edit hot-swaps the
// page module behind its entry's `load`.
declare module "virtual:biac-pages" {
  export type { NavDirectory, NavPage, NavTree } from "@contract/manifest";

  /** One manifest row per page; `load` is added by the SPA's page types. */
  export const pages: import("./features/pages/types").LoadablePageEntry[];

  export const navTree: import("@contract/manifest").NavTree;

  /**
   * Calls `listener` after a page module was hot-swapped in dev — every
   * entry's `load` already resolves to the new module by then. A no-op in a
   * production build. Returns the unsubscribe function.
   */
  export function subscribePageUpdates(listener: () => void): () => void;
}
