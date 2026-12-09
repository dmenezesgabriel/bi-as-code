import type { Logger } from "vite";
import type { DataLoaderLog } from "./data-loader.js";

/**
 * Loader runs in the dev terminal and the build output: run lines through
 * vite's logger so they carry its timestamps, the loader's own stderr
 * verbatim — the same stream a loader run by hand would write to.
 *
 * @example
 * runDataLoaders(root, viteLoaderLog(server.config.logger), interpreters);
 */
export function viteLoaderLog(logger: Logger): DataLoaderLog {
  return {
    info: (line) => logger.info(line, { timestamp: true }),
    error: (line) => logger.error(line, { timestamp: true }),
    stderr: (chunk) => process.stderr.write(chunk),
  };
}
