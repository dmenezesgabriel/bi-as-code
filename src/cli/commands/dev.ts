import { parseArgs } from "node:util";
import { createServer } from "vite";
import { pagesPlugin } from "../../engine/pages-plugin.js";
import { awaitFirstDependencyOptimization } from "../../engine/dev-dependency-warmup.js";
import {
  closeOnExitSignals,
  parsePort,
  resolveProjectRoot,
  WEB_CONFIG,
} from "./web-project.js";

export interface DevOptions {
  /** Directory containing `pages/`; defaults to the current directory. */
  projectRoot: string;
  /** Override for the web config's `server.port`; 0 binds an ephemeral port. */
  port?: number;
}

export function parseDevArgs(args: string[]): DevOptions {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { port: { type: "string" } },
  });
  return {
    projectRoot: resolveProjectRoot("dev", positionals),
    port: parsePort(values.port),
  };
}

/**
 * Starts the vite dev server for `projectRoot`'s pages and returns once it is
 * listening and can serve a page without booting its dependency optimizer —
 * the open sockets keep the process alive, and SIGINT/SIGTERM close the server
 * before exiting 0 so Ctrl-C looks clean.
 *
 * @example
 * // in main.ts: case "dev": await dev(["site", "--port", "0"]);
 */
export async function dev(args: string[]): Promise<void> {
  const { projectRoot, port } = parseDevArgs(args);
  const server = await createServer({
    configFile: WEB_CONFIG,
    plugins: [...pagesPlugin(projectRoot)],
    server: port === undefined ? {} : { port },
  });
  await server.listen();
  closeOnExitSignals(server);
  // A cold cache pays the scan and the optimize bundle here, before the URL
  // advertises readiness, so the first page load never waits on them.
  if (await awaitFirstDependencyOptimization(server)) {
    console.log("biac dev — dependencies optimized");
  }
  console.log(`biac dev — serving ${projectRoot}`);
  server.printUrls();
}
