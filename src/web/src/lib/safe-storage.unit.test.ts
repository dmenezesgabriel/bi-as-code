import { describe, expect, it } from "vitest";
import {
  guardedStorage,
  type StoragePort,
  type StorageSlot,
} from "./safe-storage";

/** A storage whose access and both operations throw, as a browser can. */
class ThrowingStorage {
  readonly getItem = (): string | null => {
    throw new Error("storage is not available in this context");
  };
  readonly setItem = (): void => {
    throw new Error("storage is not available in this context");
  };
}

/** An in-memory stand-in for one origin's Web Storage. */
class MemoryStorage {
  readonly entries = new Map<string, string>();
  getItem = (key: string): string | null => this.entries.get(key) ?? null;
  setItem = (key: string, value: string): void => {
    this.entries.set(key, value);
  };
}

function slotOf(port: StoragePort | undefined): StorageSlot {
  return () => port;
}

function slotThatThrows(): StorageSlot {
  return () => {
    throw new Error("the storage getter itself throws");
  };
}

describe("guardedStorage", () => {
  it("reads a written value back", () => {
    const store = guardedStorage(slotOf(new MemoryStorage()));

    store.write("biac.theme", "dark");

    expect(store.read("biac.theme")).toBe("dark");
  });

  it("reads null when the runtime has no storage at all", () => {
    const store = guardedStorage(slotOf(undefined));

    expect(store.read("biac.theme")).toBeNull();
  });

  it("reads null and writes nothing when the storage getter throws", () => {
    const store = guardedStorage(slotThatThrows());

    expect(store.read("biac.theme")).toBeNull();
    expect(() => store.write("biac.theme", "dark")).not.toThrow();
  });

  it("reads null and writes nothing when the operations throw", () => {
    const store = guardedStorage(slotOf(new ThrowingStorage()));

    expect(store.read("biac.theme")).toBeNull();
    expect(() => store.write("biac.theme", "dark")).not.toThrow();
  });

  it("keeps a private-mode store's earlier entries readable", () => {
    const memory = new MemoryStorage();
    const store = guardedStorage(slotOf(memory));

    store.write("biac.lang", "fr");
    memory.setItem = () => {
      throw new Error("quota exceeded");
    };

    expect(store.read("biac.lang")).toBe("fr");
    expect(() => store.write("biac.lang", "de")).not.toThrow();
  });
});
