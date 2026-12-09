import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { guardedStorage, type StoragePort } from "./safe-storage";

/** A storage that throws on every operation, as a private-mode one does. */
const throwingPort: StoragePort = {
  getItem: () => {
    throw new Error("storage unavailable");
  },
  setItem: () => {
    throw new Error("storage unavailable");
  },
};

/** An origin's storage, in memory. */
function memoryPort(): StoragePort {
  const entries = new Map<string, string>();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

describe("a guarded storage", () => {
  it("never throws and never invents a value, whatever the key and storage state", () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.string(),
        fc.boolean(),
        (key, value, slotPresent) => {
          const store = guardedStorage(() =>
            slotPresent ? throwingPort : undefined,
          );

          store.write(key, value);

          expect(store.read(key)).toBeNull();
        },
      ),
    );
  });

  it("round-trips every written value through a working storage", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (key, value) => {
        const port = memoryPort();
        const store = guardedStorage(() => port);

        store.write(key, value);

        expect(store.read(key)).toBe(value);
      }),
    );
  });
});
