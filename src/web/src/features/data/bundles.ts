import type { DuckDBBundles } from "@duckdb/duckdb-wasm";
import mvpModule from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url&no-inline";
import mvpWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url&no-inline";
import ehModule from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url&no-inline";
import ehWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url&no-inline";

/**
 * Self-hosted duckdb-wasm bundles: each `?url` makes vite emit the file as
 * a fingerprinted asset and hand back its URL, so the wasm module and its
 * worker script never leave the origin — no CDN fetch, no importScripts
 * blob. `coi` is omitted: it needs cross-origin-isolation headers the dev
 * server does not send, and `selectBundle` would only pick it under them.
 *
 * `no-inline` is what keeps the files as files. A library build inlines
 * every asset regardless of `build.assetsInlineLimit` (vite's `shouldInline`
 * returns true whenever `build.lib` is set), so without the modifier the
 * exported widget module carries both bundles and their workers as base64 —
 * 95 MB of payload a host would parse before running a line. The modifier
 * makes the lib build emit them as the SPA's own hashed files instead, which
 * is also why `buildWidgetModules` pins their `assetFileNames`.
 */
export const duckDbBundles: DuckDBBundles = {
  mvp: { mainModule: mvpModule, mainWorker: mvpWorker },
  eh: { mainModule: ehModule, mainWorker: ehWorker },
};
