import type { Plugin } from "vite";
import { buildOutputPlugin } from "./build-output-plugin.js";
import { resolveDuckDBExtensionSourceDir } from "./duckdb-extensions.js";
import { devServerPlugin } from "./dev-server-plugin.js";
import { hotUpdatePlugin } from "./hot-update-plugin.js";
import { indexHtmlPlugin } from "./index-html-plugin.js";
import type { PagePipelineJournal } from "./page-pipeline-journal.js";
import { pageTransformPlugin } from "./page-transform-plugin.js";
import { projectContext, type ProjectContext } from "./project-context.js";
import { projectPaths } from "./project-paths.js";
import { QuerySnapshotStore } from "./query-snapshots.js";
import { virtualModulesPlugin } from "./virtual-modules-plugin.js";

/**
 * Vite plugins that put every page under `pages/` (`.md` and `.mdx`) inside
 * the module graph: each compiles to an MDX module through the transform
 * plugin, and `virtual:biac-pages` serves the page manifest the SPA builds
 * its routes from. A page that fails to compile fails `vite build`; the dev
 * server instead serves a module carrying the error, which the SPA renders
 * where the page would be — an author mid-edit keeps the app, and the next
 * good save hot-updates like any other. Because pages are real modules,
 * edits hot-update through vite's normal HMR propagation: the manifest
 * accepts every page module, so a content edit swaps the page in place.
 * An edit that changes the manifest itself — a page added or removed, a nav
 * front-matter field edited — invalidates the manifest module, which no
 * importer accepts: propagation dead-ends into a full reload and the route
 * tree rebuilds.
 *
 * One plugin per concern, over one shared {@link ProjectContext}: the core
 * (`biac:pages`), the virtual modules, page transforms, the build output, the
 * index.html tags, the dev server and the hot-update hook.
 *
 * @example
 * const server = await createServer({
 *   root: webDir,
 *   plugins: [...pagesPlugin(process.cwd())],
 * });
 */
export function pagesPlugin(
  projectRoot: string,
  journal?: PagePipelineJournal,
): Plugin[] {
  const context = projectContext(projectPaths(projectRoot), journal);
  const snapshots = new QuerySnapshotStore();
  return [
    pipelineCorePlugin(
      context,
      resolveDuckDBExtensionSourceDir(projectRoot) !== null,
    ),
    virtualModulesPlugin(context, snapshots),
    pageTransformPlugin(context, snapshots),
    buildOutputPlugin(context, snapshots),
    indexHtmlPlugin(context),
    devServerPlugin(context),
    hotUpdatePlugin(context),
  ];
}

/**
 * The pipeline's anchor. It keeps the bare `biac:pages` name the SPA's
 * empty-project fallback disarms itself on (`src/web/vite.config.ts`), and
 * owns the two config hooks every other part of the pipeline depends on.
 */
function pipelineCorePlugin(
  context: ProjectContext,
  hasDuckDBExtensions: boolean,
): Plugin {
  return {
    name: "biac:pages",
    config() {
      return {
        resolve: {
          // Page modules compile under the project root, outside the vite
          // root's node_modules reach — dedupe forces react to resolve from
          // the web root so pages and the SPA share one runtime copy.
          dedupe: ["react", "react-dom"],
        },
        // vite's default CORS rule lets every loopback origin read every
        // response, pages and modules included; `/data/` answers only the
        // origins `embed.dataOrigins` lists instead (ADR-0025).
        server: { cors: false },
        // The SPA bakes in whether the project serves the pinned extensions
        // same-origin. Without the opt-in package, `installBundledExtensions`
        // is skipped and duckdb-wasm fetches from DuckDB's host.
        define: {
          "import.meta.env.BIAC_DUCKDB_EXTENSIONS":
            JSON.stringify(hasDuckDBExtensions),
        },
      };
    },
    configResolved(config) {
      // Pages live outside the vite root, so /@fs/ requests need the project
      // root allowed — without it every page module 403s outside the vite
      // workspace root.
      config.server.fs.allow.push(context.paths.root);
      context.recordCommand(config.command);
    },
  };
}
