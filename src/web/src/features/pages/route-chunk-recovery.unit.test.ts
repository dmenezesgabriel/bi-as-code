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

describe("isChunkLoadError", () => {
  it.each([
    [
      "a Webpack ChunkLoadError",
      chunkLoadError("Loading chunk 7 failed", "ChunkLoadError"),
    ],
    [
      "Chrome's dynamic import message",
      chunkLoadError(
        "Failed to fetch dynamically imported module: http://localhost/assets/weekly-review.js",
      ),
    ],
    [
      "Firefox's dynamic import message",
      chunkLoadError(
        "error loading dynamically imported module: http://localhost/assets/weekly-review.js",
      ),
    ],
    [
      "Safari's module script message",
      chunkLoadError("Importing a module script failed."),
    ],
    [
      "Vite's failed CSS preload message",
      new Error("Unable to preload CSS for /assets/page.css"),
    ],
    [
      "a module script MIME error",
      chunkLoadError(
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
    const storage = inMemorySafeStorage();
    const { ports, reloads } = recordingReloadPorts(storage, "/weekly-review");

    // Act
    const first = recoverRouteChunkOnce(chunkLoadError(), ports);

    // Assert
    expect(first).toBe(true);
    expect(reloads()).toBe(1);
    expect(storage.read("biac.route-chunk-reload")).not.toBeNull();
  });

  it("refuses a second reload for the same route until the guard is cleared", () => {
    // Arrange
    const storage = inMemorySafeStorage();
    const { ports, reloads } = recordingReloadPorts(storage, "/weekly-review");
    recoverRouteChunkOnce(chunkLoadError(), ports);

    // Act
    const second = recoverRouteChunkOnce(chunkLoadError(), ports);

    // Assert
    expect(second).toBe(false);
    expect(reloads()).toBe(1);
  });

  it("does not reload when storage refuses the marker write", () => {
    // Arrange
    const { ports, reloads } = recordingReloadPorts(
      refusingSafeStorage(),
      "/weekly-review",
    );

    // Act
    const recovered = recoverRouteChunkOnce(chunkLoadError(), ports);

    // Assert
    expect(recovered).toBe(false);
    expect(reloads()).toBe(0);
  });

  it("ignores non-chunk errors without touching the marker or reloading", () => {
    // Arrange
    const storage = inMemorySafeStorage();
    const { ports, reloads } = recordingReloadPorts(storage, "/weekly-review");

    // Act
    const recovered = recoverRouteChunkOnce(
      new Error("page load exploded"),
      ports,
    );

    // Assert
    expect(recovered).toBe(false);
    expect(reloads()).toBe(0);
    expect(storage.entries.size).toBe(0);
  });

  it("allows another reload after a successful load clears the guard", () => {
    // Arrange
    const storage = inMemorySafeStorage();
    const { ports, reloads } = recordingReloadPorts(storage, "/weekly-review");
    recoverRouteChunkOnce(chunkLoadError(), ports);
    clearRouteChunkReload(storage);

    // Act
    const next = recoverRouteChunkOnce(chunkLoadError(), ports);

    // Assert
    expect(next).toBe(true);
    expect(reloads()).toBe(2);
  });
});
