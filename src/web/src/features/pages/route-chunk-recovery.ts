import type { SafeStorage } from "../../lib/safe-storage";

/**
 * Once-only reload recovery for a page route whose lazy chunk failed to load.
 *
 * A static build behind an auth proxy can have a route's script request
 * redirected to the sign-in HTML when the session expires. Reloading the
 * route lets the proxy renew the session and serve the app, but the same
 * failure on the next load (a genuinely missing chunk) must not reload
 * again: it falls through to the route error face. The guard lives in
 * sessionStorage per tab and is cleared by a successful route load.
 */

const RELOAD_MARKER_KEY = "biac.route-chunk-reload";

const CHUNK_LOAD_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css for/i,
  /failed to load module script/i,
  /loading chunk [\w.-]+ failed/i,
];

/** Inputs the route loader needs to recover a failed chunk exactly once. */
export interface RouteChunkReloadPorts {
  readonly storage: SafeStorage;
  /** The manifest route path, e.g. "/weekly-review". */
  readonly route: string;
  readonly reload: () => void;
}

/**
 * True when `error` is a lazy module/chunk load failure rather than an
 * ordinary page render or loader error. Native ESM dynamic imports throw
 * browser-specific `TypeError` messages; Webpack-style loaders name the
 * error `ChunkLoadError`.
 *
 * @example
 * isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: /assets/a.js")); // → true
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "ChunkLoadError") return true;
  return CHUNK_LOAD_ERROR_PATTERNS.some((pattern) =>
    pattern.test(error.message),
  );
}

/**
 * Marks `route` as reloaded and calls `reload()` if this is its first chunk
 * failure. Returns false when the error is not a chunk failure, when the
 * route already reloaded once, or when storage cannot retain the marker —
 * the last case prevents an unbounded reload loop in a browser that denies
 * sessionStorage.
 *
 * @example
 * if (recoverRouteChunkOnce(error, { storage, route, reload })) return pending;
 */
export function recoverRouteChunkOnce(
  error: unknown,
  { storage, route, reload }: RouteChunkReloadPorts,
): boolean {
  if (!isChunkLoadError(error)) return false;
  const marker = routeMarker(route);
  if (storage.read(RELOAD_MARKER_KEY) === marker) return false;
  storage.write(RELOAD_MARKER_KEY, marker);
  if (storage.read(RELOAD_MARKER_KEY) !== marker) return false;
  reload();
  return true;
}

/**
 * Clears the once-only guard after a route loads successfully, so a later
 * transient chunk failure on the same tab recovers again.
 *
 * @example
 * const module = await entry.load();
 * clearRouteChunkReload(storage);
 */
export function clearRouteChunkReload(storage: SafeStorage): void {
  if (storage.read(RELOAD_MARKER_KEY) !== null) {
    storage.write(RELOAD_MARKER_KEY, "");
  }
}

function routeMarker(route: string): string {
  // The prefix keeps an empty route from colliding with the cleared value.
  return `route:${route}`;
}
