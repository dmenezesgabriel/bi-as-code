import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { SafeStorage } from "../../lib/safe-storage";
import {
  clearRouteChunkReload,
  isChunkLoadError,
  recoverRouteChunkOnce,
} from "./route-chunk-recovery";

/** A `SafeStorage` over an in-memory map, the seam the guard writes through. */
class InMemorySafeStorage implements SafeStorage {
  readonly entries = new Map<string, string>();

  read(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  write(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

/** A storage that drops writes, as a full or denied private-mode one can. */
class RefusingSafeStorage implements SafeStorage {
  read(): string | null {
    return null;
  }

  write(): void {}
}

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
  .map(([prefix, suffix]) => new TypeError(`${prefix}${suffix}`));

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
        const storage = new InMemorySafeStorage();
        let reloads = 0;

        const recovered = recoverRouteChunkOnce(error, {
          storage,
          route: path,
          reload: () => {
            reloads += 1;
          },
        });

        expect(recovered).toBe(false);
        expect(reloads).toBe(0);
        expect(storage.entries.size).toBe(0);
      }),
    );
  });

  it("reloads at most once per route until a successful load clears the guard", () => {
    fc.assert(
      fc.property(chunkError, route, (error, path) => {
        const storage = new InMemorySafeStorage();
        let reloads = 0;
        const ports = {
          storage,
          route: path,
          reload: () => {
            reloads += 1;
          },
        };

        const first = recoverRouteChunkOnce(error, ports);
        const second = recoverRouteChunkOnce(error, ports);
        const third = recoverRouteChunkOnce(error, ports);

        expect([first, second, third]).toEqual([true, false, false]);
        expect(reloads).toBe(1);

        clearRouteChunkReload(storage);
        expect(recoverRouteChunkOnce(error, ports)).toBe(true);
        expect(reloads).toBe(2);
      }),
    );
  });

  it("never reloads when storage cannot retain the marker, so a browser without storage cannot loop", () => {
    fc.assert(
      fc.property(chunkError, route, (error, path) => {
        let reloads = 0;

        const recovered = recoverRouteChunkOnce(error, {
          storage: new RefusingSafeStorage(),
          route: path,
          reload: () => {
            reloads += 1;
          },
        });

        expect(recovered).toBe(false);
        expect(reloads).toBe(0);
      }),
    );
  });
});
