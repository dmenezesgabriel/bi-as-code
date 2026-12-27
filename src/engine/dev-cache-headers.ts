import type { Connect } from "vite";

/** One year, immutable: the asset's path is versioned by its package/dep hash. */
export const DEV_IMMUTABLE_CACHE_CONTROL =
  "public, max-age=31536000, immutable";

// Vite's transform middleware already marks `/node_modules/.vite/deps/*`
// immutable, but its raw-file middleware serves `/@fs/.../node_modules/...`
// (duckdb-wasm, workers checked in below) with no Cache-Control — a reload
// revalidates the 34 MB wasm and fonts even though the file cannot change
// without restarting the server.
const CACHEABLE_DEV_ASSET = [
  /^\/@fs\/.*\/node_modules\/.*\.wasm$/,
  /^\/node_modules\/\.vite\/deps\/.*\.(?:js|mjs|css)$/,
];

/**
 * The immutable Cache-Control for a dev-server asset URL, or undefined when
 * the URL is application code whose edits must stay live.
 *
 * @example
 * devAssetCacheControl("/@fs/repo/node_modules/pkg/duckdb-eh.wasm"); // → "public, max-age=31536000, immutable"
 * devAssetCacheControl("/src/main.tsx"); // → undefined
 */
export function devAssetCacheControl(
  url: string | undefined,
): string | undefined {
  const pathname = (url ?? "").split("?")[0] ?? "";
  return CACHEABLE_DEV_ASSET.some((pattern) => pattern.test(pathname))
    ? DEV_IMMUTABLE_CACHE_CONTROL
    : undefined;
}

/**
 * Marks immutable dev assets (prebundled deps and node_modules wasm) before
 * Vite's raw-file middleware answers them, so reloads reuse the cached bytes.
 *
 * @example
 * server.middlewares.use(devCacheHeadersMiddleware());
 */
export function devCacheHeadersMiddleware(): Connect.NextHandleFunction {
  return (request, response, next) => {
    const cacheControl = devAssetCacheControl(request.url);
    const cacheable = request.method === "GET" || request.method === "HEAD";
    if (cacheControl !== undefined && cacheable) {
      response.setHeader("Cache-Control", cacheControl);
    }
    next();
  };
}
