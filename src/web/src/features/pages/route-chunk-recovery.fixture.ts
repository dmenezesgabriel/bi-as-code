import { guardedStorage, type SafeStorage } from "../../lib/safe-storage";
import type { RouteChunkReloadPorts } from "./route-chunk-recovery";

/** An in-memory `SafeStorage` over the real guarded seam. */
export function inMemorySafeStorage(): SafeStorage & {
  readonly entries: Map<string, string>;
} {
  const entries = new Map<string, string>();
  const store = guardedStorage(() => ({
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
  }));
  return Object.assign(store, { entries });
}

/** A storage that drops writes, as a full or denied private-mode one can. */
export function refusingSafeStorage(): SafeStorage {
  return guardedStorage(() => ({
    getItem: () => null,
    setItem: () => undefined,
  }));
}

export function chunkLoadError(
  message = "Failed to fetch dynamically imported module: /assets/page.js",
  name = "TypeError",
): Error {
  const error = new TypeError(message);
  error.name = name;
  return error;
}

/** Recovery ports whose reload call is counted for assertions. */
export function recordingReloadPorts(
  storage: SafeStorage,
  route: string,
): { readonly ports: RouteChunkReloadPorts; reloads(): number } {
  let count = 0;
  const ports: RouteChunkReloadPorts = {
    storage,
    route,
    reload: () => {
      count += 1;
    },
  };
  return { ports, reloads: () => count };
}
