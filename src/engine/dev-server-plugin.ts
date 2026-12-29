import type { Plugin, ViteDevServer } from "vite";
import {
  DUCKDB_EXTENSION_ROOT,
  duckdbExtensionRepositoryPath,
} from "../contract/duckdb-extensions.js";
import { createAgentBridge } from "./agent-bridge.js";
import { createDataLoaderCache } from "./data-loader.js";
import { dataCorsMiddleware } from "./data-cors.js";
import { devCacheHeadersMiddleware } from "./dev-cache-headers.js";
import {
  resolveDuckDBExtensionSourceDir,
  verifyDuckDBExtensionFiles,
} from "./duckdb-extensions.js";
import { watchFileAppearance } from "./file-appearance-watch.js";
import { frameAncestorsMiddleware } from "./frame-ancestors.js";
import { mcpDevServer } from "./mcp-dev-server.js";
import { pageSourceEndpoint } from "./page-source-endpoint.js";
import type { ProjectContext } from "./project-context.js";
import { duckdbExtensionMiddleware } from "./serve-duckdb-extensions.js";
import { serveDataDir } from "./serve-data-dir.js";
import { TRANSLATIONS_FILE } from "./translations-file.js";
import { viteLoaderLog } from "./vite-loader-log.js";

/**
 * Mounts the dev server's routes in order: the framing policy over every
 * response, `/data`'s CORS policy, the data directory itself, and the
 * editor's write path into `pages/`. Also watches the project directories and
 * files the pipeline reacts to — `pages/`, `data/`, `partials/`,
 * `components/`, `translations.yaml` and the config.
 *
 * @example
 * // in pagesPlugin: devServerPlugin(context)
 */
export function devServerPlugin(context: ProjectContext): Plugin {
  const { paths, getConfig } = context;
  let stopWatchingTranslations: (() => void) | undefined;
  return {
    name: "biac:pages:dev-server",
    // The appearance watch below is a plain directory watch, which vite's own
    // watcher close does not own; the container's closeBundle runs on
    // `vite build` and on `server.close()` alike.
    closeBundle() {
      stopWatchingTranslations?.();
      stopWatchingTranslations = undefined;
    },
    configureServer(server) {
      // First, so every response — shell, modules, /data, errors — carries
      // the framing policy (ADR-0022), read fresh after a config edit.
      server.middlewares.use(
        frameAncestorsMiddleware(async () => (await getConfig()).embed.origins),
      );
      server.middlewares.use(devCacheHeadersMiddleware());
      server.middlewares.use(
        "/data",
        dataCorsMiddleware(async () => (await getConfig()).embed.dataOrigins),
      );
      // The pinned DuckDB extension repository: verified once at startup and
      // served same-origin only when the project installs
      // `@biac/duckdb-extensions`. Without it, duckdb-wasm fetches from the
      // public host as it did before extensions were vendored.
      const extensionSourceDir = resolveDuckDBExtensionSourceDir(paths.root);
      if (extensionSourceDir !== null) {
        verifyDuckDBExtensionFiles(extensionSourceDir);
        server.middlewares.use(
          `/${DUCKDB_EXTENSION_ROOT}`,
          dataCorsMiddleware(async () => (await getConfig()).embed.dataOrigins),
        );
        server.middlewares.use(
          `/${duckdbExtensionRepositoryPath()}`,
          duckdbExtensionMiddleware(extensionSourceDir),
        );
      }
      // sql: sources resolve to /data/<path> — served from the real
      // directory so dev and the copied build/data/ stay identical.
      server.middlewares.use(
        "/data",
        serveDataDir(
          paths.dataDir,
          createDataLoaderCache(
            paths.root,
            viteLoaderLog(server.config.logger),
          ),
          async () => (await getConfig()).interpreters,
        ),
      );
      // The editor's write path into pages/. configureServer runs for the
      // dev server only — `vite build` and `vite preview` never mount it.
      server.middlewares.use(
        "/__biac/page-source",
        pageSourceEndpoint(paths.pagesDir),
      );
      // The agent's loopback-only MCP endpoint; configureServer runs for the
      // dev server only, so preview and build never mount it (ADR-0010).
      const bridge = createAgentBridge(server.environments.client.hot, () =>
        devUrl(server),
      );
      server.middlewares.use("/mcp", mcpDevServer(context, bridge));
      // Watched even with no page reading it: the memo must drop on an edit
      // so the next page to name a key checks it against the new file. Its
      // appearance cannot come from this watcher: a path that does not exist
      // yet is registered asynchronously (chokidar watches its parent), and a
      // creation that lands before that is never reported — so the project
      // root's directory watch reports it, installed synchronously.
      stopWatchingTranslations = watchFileAppearance({
        dir: paths.root,
        file: TRANSLATIONS_FILE,
        onChange: () =>
          context.reloadProjectFiles(
            server.environments.client,
            paths.translationsFile,
          ),
      });
      server.watcher.add(paths.translationsFile);
      server.watcher.add(paths.pagesDir);
      server.watcher.add(paths.configFile);
      server.watcher.add(paths.dataDir);
      // A created fragment repairs a page that failed on it, and no page can
      // watch a file that did not exist: the directory is what reports it.
      // The same holds for a project component, whose file is its
      // registration. A directory that does not exist when the server starts
      // is not reported when it appears, for either kind (measured on vite
      // 8.3.7): the page that failed on the first file in it stays failed
      // until that page is saved again or the server restarts — a browser
      // reload serves the cached page and changes nothing. Once that compile
      // has read the file, the page's module graph watches it, so later edits
      // hot-update as usual.
      server.watcher.add(paths.partialsDir);
      server.watcher.add(paths.componentsDir);
    },
  };
}

function devUrl(server: ViteDevServer): string {
  return (
    server.resolvedUrls?.local[0] ??
    `http://localhost:${server.config.server.port ?? 5175}/`
  );
}
