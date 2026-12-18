import { describe, expect, it } from "vitest";
import type { SafeStorage } from "../../lib/safe-storage";
import {
  clearRouteChunkReload,
  isChunkLoadError,
  recoverRouteChunkOnce,
} from "./route-chunk-recovery";

/** A `SafeStorage` backed by a map, with reads and writes behaving normally. */
class InMemorySafeStorage implements SafeStorage {
  readonly entries = new Map<string, string>();

  read(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  write(key: string, value: string): void {
    this.entries.set(key, value);
  }
}

/** A `SafeStorage` whose writes are dropped, as a full or denied storage is. */
class ReadOnlySafeStorage implements SafeStorage {
  read(): string | null {
    return null;
  }

  write(): void {}
}

function chunkError(
  message = "Failed to fetch dynamically imported module: /assets/page.js",
  name = "TypeError",
): Error {
  const error = new TypeError(message);
  error.name = name;
  return error;
}

describe("isChunkLoadError", () => {
  it.each([
    [
      "a Webpack ChunkLoadError",
      chunkError("Loading chunk 7 failed", "ChunkLoadError"),
    ],
    [
      "Chrome's dynamic import message",
      chunkError(
        "Failed to fetch dynamically imported module: http://localhost/assets/weekly-review.js",
      ),
    ],
    [
      "Firefox's dynamic import message",
      chunkError(
        "error loading dynamically imported module: http://localhost/assets/weekly-review.js",
      ),
    ],
    [
      "Safari's module script message",
      chunkError("Importing a module script failed."),
    ],
    [
      "Vite's failed CSS preload message",
      new Error("Unable to preload CSS for /assets/page.css"),
    ],
    [
      "a module script MIME error",
      chunkError(
        "Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of text/html",
      ),
    ],
    ["a Webpack chunk number", new Error("Loading chunk 42 failed.")],
  ])("recognizes %s", (_case, error) => {
    expect(isChunkLoadError(error)).toBe(true);
  });

  it.each([
    ["a plain render error", new Error("Cannot read properties of undefined")],
    ["a loader error", new Error("page load exploded")],
    ["a syntax error", new SyntaxError("Unexpected token '<'")],
    ["a string throw", "Failed to fetch dynamically imported module"],
    ["null", null],
  ])("rejects %s", (_case, error) => {
    expect(isChunkLoadError(error)).toBe(false);
  });
});

describe("recoverRouteChunkOnce", () => {
  it("marks the route and reloads once for a chunk-load failure", () => {
    // Arrange
    const storage = new InMemorySafeStorage();
    let reloads = 0;

    // Act
    const first = recoverRouteChunkOnce(chunkError(), {
      storage,
      route: "/weekly-review",
      reload: () => {
        reloads += 1;
      },
    });

    // Assert
    expect(first).toBe(true);
    expect(reloads).toBe(1);
    expect(storage.read("biac.route-chunk-reload")).not.toBeNull();
  });

  it("refuses a second reload for the same route until the guard is cleared", () => {
    // Arrange
    const storage = new InMemorySafeStorage();
    let reloads = 0;
    const ports = {
      storage,
      route: "/weekly-review",
      reload: () => {
        reloads += 1;
      },
    };
    recoverRouteChunkOnce(chunkError(), ports);

    // Act
    const second = recoverRouteChunkOnce(chunkError(), ports);

    // Assert
    expect(second).toBe(false);
    expect(reloads).toBe(1);
  });

  it("does not reload when storage refuses the marker write", () => {
    // Arrange
    let reloads = 0;

    // Act
    const recovered = recoverRouteChunkOnce(chunkError(), {
      storage: new ReadOnlySafeStorage(),
      route: "/weekly-review",
      reload: () => {
        reloads += 1;
      },
    });

    // Assert
    expect(recovered).toBe(false);
    expect(reloads).toBe(0);
  });

  it("ignores non-chunk errors without touching the marker or reloading", () => {
    // Arrange
    const storage = new InMemorySafeStorage();
    let reloads = 0;

    // Act
    const recovered = recoverRouteChunkOnce(new Error("page load exploded"), {
      storage,
      route: "/weekly-review",
      reload: () => {
        reloads += 1;
      },
    });

    // Assert
    expect(recovered).toBe(false);
    expect(reloads).toBe(0);
    expect(storage.entries.size).toBe(0);
  });

  it("allows another reload after a successful load clears the guard", () => {
    // Arrange
    const storage = new InMemorySafeStorage();
    let reloads = 0;
    const ports = {
      storage,
      route: "/weekly-review",
      reload: () => {
        reloads += 1;
      },
    };
    recoverRouteChunkOnce(chunkError(), ports);
    clearRouteChunkReload(storage);

    // Act
    const next = recoverRouteChunkOnce(chunkError(), ports);

    // Assert
    expect(next).toBe(true);
    expect(reloads).toBe(2);
  });
});
