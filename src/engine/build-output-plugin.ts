import { join } from "node:path";
import type { Plugin } from "vite";
import {
  copyDataDir,
  copyLoaderOutputs,
  runDataLoaders,
} from "./build-data-dir.js";
import {
  assertRoutesBuildable,
  copyShellToRoutes,
} from "./build-route-pages.js";
import {
  copyDuckDBExtensions,
  resolveDuckDBExtensionSourceDir,
  verifyDuckDBExtensionFiles,
} from "./duckdb-extensions.js";
import { assertImagesResolve } from "./image-sources.js";
import { assertInternalLinksResolve } from "./internal-links.js";
import type { ProjectContext } from "./project-context.js";
import { viteLoaderLog } from "./vite-loader-log.js";

/**
 * The build-only half of the pipeline. `buildStart` asserts what a static
 * build cannot discover at request time — a route tree, internal links,
 * images, a runnable loader — before any output is written, so a broken
 * project fails in the time it takes to run and leaves no half-written
 * `build/` behind. `writeBundle` then copies the resolved data and the SPA
 * shell into the output.
 *
 * @example
 * // in pagesPlugin: buildOutputPlugin(context)
 */
export function buildOutputPlugin(context: ProjectContext): Plugin {
  const { paths, getConfig } = context;
  // Build only: each loader target → its up-to-date output in the cache.
  let loaderOutputs: Map<string, string> = new Map();
  return {
    name: "biac:pages:build",
    async buildStart() {
      if (context.isDevServer()) return;
      assertRoutesBuildable(paths.root);
      await assertInternalLinksResolve(paths.root);
      const { interpreters } = await getConfig();
      await assertImagesResolve(paths.root, interpreters);
      // The extension package is opt-in: a project without it builds normally
      // and the browser fetches extensions from DuckDB's host.
      const extensionSourceDir = resolveDuckDBExtensionSourceDir(paths.root);
      if (extensionSourceDir !== null) {
        verifyDuckDBExtensionFiles(extensionSourceDir);
      }
      loaderOutputs = await runDataLoaders(
        paths.root,
        viteLoaderLog(this.environment.logger),
        interpreters,
      );
    },
    async writeBundle({ dir }) {
      if (dir === undefined) {
        throw new Error(
          `biac:pages:build needs a build output directory to copy data/ into, got output.dir=${dir} (expected a path string)`,
        );
      }
      const { interpreters } = await getConfig();
      await copyDataDir(paths.dataDir, join(dir, "data"), interpreters);
      await copyLoaderOutputs(loaderOutputs, join(dir, "data"));
      const extensionSourceDir = resolveDuckDBExtensionSourceDir(paths.root);
      if (extensionSourceDir !== null) {
        await copyDuckDBExtensions(dir, extensionSourceDir);
      }
      await copyShellToRoutes(dir, paths.root);
    },
  };
}
