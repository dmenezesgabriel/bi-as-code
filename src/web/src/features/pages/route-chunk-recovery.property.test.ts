import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  clearRouteChunkReload,
  isChunkLoadError,
  recoverRouteChunkOnce,
} from "./route-chunk-recovery";
import {
  chunkLoadError,
  inMemorySafeStorage,
  recordingReloadPorts,
  refusingSafeStorage,
} from "./route-chunk-recovery.fixture";

const chunkError = fc
  .tuple(
    fc.constantFrom(
      "Failed to fetch dynamically imported module: /assets/page.js",
      "error loading dynamically imported module: /assets/page.js",
      "Importing a module script failed.",
      "Loading chunk 7 failed.",
    ),
    fc.string(),
  )
  .map(([prefix, suffix]) => chunkLoadError(`${prefix}${suffix}`));

const nonChunkError = fc
  .tuple(
    fc.constantFrom("render failed", "query failed", "parse failed"),
    fc.string(),
  )
  .map(([prefix, suffix]) => new Error(`${prefix}${suffix}`));

const route = fc.string();

describe("route chunk recovery invariants", () => {
  it("recognizes every generated chunk-load failure, whatever its suffix", () => {
    fc.assert(
      fc.property(chunkError, (error) => {
        expect(isChunkLoadError(error)).toBe(true);
      }),
    );
  });

  it("never reloads a generated non-chunk error", () => {
    fc.assert(
      fc.property(nonChunkError, route, (error, path) => {
        const storage = inMemorySafeStorage();
        const { ports, reloads } = recordingReloadPorts(storage, path);

        const recovered = recoverRouteChunkOnce(error, ports);

        expect(recovered).toBe(false);
        expect(reloads()).toBe(0);
        expect(storage.entries.size).toBe(0);
      }),
    );
  });

  it("reloads at most once per route until a successful load clears the guard", () => {
    fc.assert(
      fc.property(chunkError, route, (error, path) => {
        const storage = inMemorySafeStorage();
        const { ports, reloads } = recordingReloadPorts(storage, path);

        const attempts = [1, 2, 3].map(() =>
          recoverRouteChunkOnce(error, ports),
        );

        expect(attempts).toEqual([true, false, false]);
        expect(reloads()).toBe(1);

        clearRouteChunkReload(storage);
        expect(recoverRouteChunkOnce(error, ports)).toBe(true);
        expect(reloads()).toBe(2);
      }),
    );
  });

  it("never reloads when storage cannot retain the marker, so a browser without storage cannot loop", () => {
    fc.assert(
      fc.property(chunkError, route, (error, path) => {
        const { ports, reloads } = recordingReloadPorts(
          refusingSafeStorage(),
          path,
        );

        const recovered = recoverRouteChunkOnce(error, ports);

        expect(recovered).toBe(false);
        expect(reloads()).toBe(0);
      }),
    );
  });
});
