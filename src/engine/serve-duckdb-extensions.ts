import { createReadStream } from "node:fs";
import type { Connect } from "vite";
import { decodePathname, resolveContained } from "./contained-path.js";
import { duckdbExtensionSourceDir } from "./duckdb-extensions.js";
import { statFile } from "./stat-file.js";

/**
 * Serves the bundled DuckDB extension repository over HTTP for `biac dev`:
 * an extension request resolves under `sourceDir`, with a missing file
 * answering `404` instead of falling through to the SPA shell. The served
 * path includes the manifest revision, so `Cache-Control: immutable` is
 * safe. `build/` already holds the same tree for preview and serve.
 *
 * @example
 * server.middlewares.use(`/${duckdbExtensionRepositoryPath()}`, duckdbExtensionMiddleware());
 */
export function duckdbExtensionMiddleware(
  sourceDir: string = duckdbExtensionSourceDir(),
): Connect.NextHandleFunction {
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.setHeader("Allow", "GET, HEAD");
      res.end();
      return;
    }
    const pathname = decodePathname(req.url);
    if (pathname === null) return endWith(res, 400);
    const file = resolveContained(sourceDir, pathname);
    if (file === null) return endWith(res, 403);
    const stats = statFile(file);
    if (stats === null) return endWith(res, 404);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/wasm");
    res.setHeader("Content-Length", String(stats.size));
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
  };
}

function endWith(
  response: { statusCode: number; end(): void },
  status: number,
): void {
  response.statusCode = status;
  response.end();
}
