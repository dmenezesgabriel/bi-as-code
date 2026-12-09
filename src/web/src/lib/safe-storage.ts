/**
 * One guarded seam over the browser's Web Storage.
 *
 * `localStorage` and `sessionStorage` throw when a reader's browser denies
 * them (private mode, a blocked third-party context) and when a quota is
 * exceeded, and the *getter itself* throws in some of those contexts — so
 * the access has to happen inside the guard too. Every persistence site
 * goes through here instead of repeating the `try`/`catch` pair.
 *
 * @example
 * const store = guardedStorage(() => globalThis.localStorage);
 * store.write("biac.theme", "dark");
 * store.read("biac.theme"); // → "dark", or null when storage is unavailable
 */
export type StoragePort = Pick<Storage, "getItem" | "setItem">;

/** Reads the storage a store wraps, at call time — the getter may throw. */
export type StorageSlot = () => StoragePort | undefined;

/** A persistence seam whose reads never throw and never invent a value. */
export interface SafeStorage {
  /** The stored text, or null when the key is absent or storage is unavailable. */
  read(key: string): string | null;
  /** Stores `value`; a refused write leaves the caller working for the session. */
  write(key: string, value: string): void;
}

export function guardedStorage(slot: StorageSlot): SafeStorage {
  const access = <T>(run: (port: StoragePort) => T, fallback: T): T => {
    try {
      const port = slot();
      return port === undefined ? fallback : run(port);
    } catch {
      return fallback;
    }
  };

  return {
    read: (key) => access((port) => port.getItem(key), null),
    write: (key, value) =>
      access((port) => port.setItem(key, value), undefined),
  };
}

/** The theme and language choices: per browser, across tabs and restarts. */
export const browserLocal: SafeStorage = guardedStorage(
  () => globalThis.localStorage,
);

/** The sidebar arrangement: per tab, dropped when the tab closes. */
export const browserSession: SafeStorage = guardedStorage(
  () => globalThis.sessionStorage,
);
