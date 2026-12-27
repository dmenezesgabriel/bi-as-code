import type { BiacConfig } from "@contract/config";
import type { NavTree } from "@contract/manifest";
import type { DeclaredLanguages } from "./features/chrome/types";
import type { LoadablePageEntry } from "./features/pages/types";
import type { LoadPageSearchDocuments } from "./features/search/types";

/**
 * What a project build hands the prebuilt shell at startup: everything the
 * shell needs that varies per project. The shell bundle imports no
 * `virtual:biac-*` module; the project build emits this object as
 * `assets/project.js`, which the shell loads through one dynamic import.
 */
export interface BiacProjectModule {
  readonly pages: LoadablePageEntry[];
  readonly navTree: NavTree;
  readonly subscribePageUpdates: (listener: () => void) => () => void;
  readonly config: BiacConfig;
  readonly getLanguages: DeclaredLanguages["get"];
  readonly subscribeLanguages: DeclaredLanguages["subscribe"];
  readonly loadSearchDocuments: LoadPageSearchDocuments;
}
