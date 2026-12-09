import { fileURLToPath } from "node:url";

/**
 * Storybook's Vite cache directory, kept apart from the app's.
 *
 * `bin/biac dev` serves `src/web` as its Vite root, so its cache lives at
 * `src/web/node_modules/.vite`. Storybook runs a second Vite instance over
 * the same root and would share that directory: two servers optimizing into
 * one place invalidate each other's `deps/` and leave a `deps_temp_*`
 * behind whenever one stops mid-optimize, which the next start then has to
 * throw away. Its own directory under the repo's `node_modules/.cache/`
 * keeps both caches warm.
 */
export const STORYBOOK_CACHE_DIR = fileURLToPath(
  new URL("../../../node_modules/.cache/storybook-vite", import.meta.url),
);

/** The app Vite instance's cache, so a test can prove the two never meet. */
export const APP_CACHE_DIR = fileURLToPath(
  new URL("../../node_modules/.vite", import.meta.url),
);
