import { join } from "node:path";
import type { Plugin } from "vite";
import { DUCKDB_EXTENSION_ROOT } from "../../contract/duckdb-extensions.js";
import { dataCorsMiddleware } from "../../engine/data-cors.js";
import { dataMediaTypeMiddleware } from "../../engine/data-media-type.js";
import { frameAncestorsMiddleware } from "../../engine/frame-ancestors.js";
import { serveCompressionMiddleware } from "../serve-compression.js";

/** The `embed` slice of `biac.config.ts` the static plugins read. */
export interface EmbedGrants {
  readonly origins: readonly string[];
  readonly dataOrigins: readonly string[];
}

/**
 * The plugins both `biac preview` and `biac serve` mount ahead of vite's
 * static server: framing policy, data and widget CORS grants, data media
 * types, response compression, and the absent MCP endpoint. Order is part of
 * the contract — the framing policy goes first.
 *
 * @example
 * vitePreview({ plugins: staticHostPlugins("/", "/site/build", embed) });
 */
export function staticHostPlugins(
  base: string,
  outDir: string,
  embed: EmbedGrants,
): Plugin[] {
  return [
    previewFramingPolicy(embed.origins),
    ...previewCorsGrants(base, embed.dataOrigins),
    previewDataMediaTypes(base, join(outDir, "data")),
    previewCompression(),
    previewMcpEndpointAbsent(base),
  ];
}

/**
 * Compresses compressible static responses for clients that accept brotli or
 * gzip. Mounted ahead of vite's static server so every file and fallback HTML
 * response passes through it.
 *
 * @example
 * // in staticHostPlugins: previewCompression()
 */
function previewCompression(): Plugin {
  return {
    name: "biac:preview-compression",
    configurePreviewServer(server) {
      server.middlewares.use(serveCompressionMiddleware());
    },
  };
}

/**
 * The MCP endpoint exists only on the dev server (ADR-0010); a static host
 * answers `/mcp` with 404 instead of the preview's SPA shell fallback.
 *
 * @example
 * // in staticHostPlugins: previewMcpEndpointAbsent("/sales/") // 404 on /sales/mcp
 */
function previewMcpEndpointAbsent(base: string): Plugin {
  return {
    name: "biac:preview-mcp-absent",
    configurePreviewServer(server) {
      server.middlewares.use(`${base}mcp`, (_req, res) => {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Not found");
      });
    },
  };
}

/**
 * Puts the framing policy ahead of vite's preview middlewares. vite's
 * `preview.headers` cannot carry it: vite 8.2.2 answers a matching
 * `If-None-Match` with a bare 304 before applying them, and a cache keeps
 * the stored headers a 304 omits (RFC 9111 §4.3.4) — so a reader who first
 * loaded a page under a longer `embed.origins` would stay framable by an
 * origin since removed.
 *
 * @example
 * vitePreview({ plugins: [previewFramingPolicy(["https://intranet.example.com"])] });
 */
function previewFramingPolicy(origins: readonly string[]): Plugin {
  return {
    name: "biac:preview-framing-policy",
    configurePreviewServer(server) {
      server.middlewares.use(frameAncestorsMiddleware(async () => origins));
    },
  };
}

/**
 * The `embed.dataOrigins` grant, mounted on every path a listed host reads
 * cross-origin — one list, one relationship:
 *
 * - `build/data/` — the files a query fetches (ADR-0025).
 * - `build/widgets/` — the module itself: a cross-origin
 *   `<script type="module">` import is a CORS fetch, refused outright
 *   without `Access-Control-Allow-Origin` echoing the host's origin
 *   (ADR-0027).
 * - `build/assets/` — the engine's wasm and worker files, which an exported
 *   module resolves beside itself (`../assets/…`); the worker is fetched and
 *   started from a blob URL, so that fetch is cross-origin too (ADR-0039).
 * - `build/_duckdb/` — the pinned DuckDB extension repository, fetched by a
 *   cross-origin widget module's worker before its first query.
 *
 * Each is a middleware ahead of vite's preview middlewares, not
 * `preview.headers`: vite answers a matching `If-None-Match` with a bare 304
 * before applying headers, and a cache keeps the stored headers a 304 omits
 * (RFC 9111 §4.3.4). Middlewares run before vite strips the base (measured
 * on vite 8.2.2), so each mount takes the prefixed path.
 *
 * @example
 * // in staticHostPlugins: previewCorsGrants("/bi-as-code/", ["https://notebook.example.com"])
 */
function previewCorsGrants(base: string, origins: readonly string[]): Plugin[] {
  const grants = [
    { name: "biac:preview-data-cors", dir: "data" },
    { name: "biac:preview-module-cors", dir: "widgets" },
    { name: "biac:preview-engine-cors", dir: "assets" },
    { name: "biac:preview-extensions-cors", dir: DUCKDB_EXTENSION_ROOT },
  ];
  return grants.map(({ name, dir }) => ({
    name,
    configurePreviewServer(server) {
      server.middlewares.use(
        `${base}${dir}`,
        dataCorsMiddleware(async () => origins),
      );
    },
  }));
}

/**
 * Types `build/data/` files under `base` ahead of vite's preview
 * middlewares, whose built-in table leaves parquet and arrow untyped.
 *
 * @example
 * vitePreview({ plugins: [previewDataMediaTypes("/bi-as-code/", "/site/build/data")] });
 */
function previewDataMediaTypes(base: string, dataDir: string): Plugin {
  return {
    name: "biac:preview-data-media-types",
    configurePreviewServer(server) {
      server.middlewares.use(`${base}data`, dataMediaTypeMiddleware(dataDir));
    },
  };
}
