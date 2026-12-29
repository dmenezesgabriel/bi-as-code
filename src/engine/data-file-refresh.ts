import type { DataUpdate } from "./data-update.js";
import { recheckSince, type Schedule } from "./missed-write-recheck.js";

/** What one reported change to a watched `data/` file can do to open pages. */
export interface DataFileRefresh {
  /** Pushes the file's current version now; `null` when it refreshes nothing. */
  push(): Promise<DataUpdate | null>;
  /** The version a push would report now — the watched file's mtime. */
  version(): number | undefined;
  /** Reports a version that was pushed, so an observer sees it happened. */
  announce(update: DataUpdate): void;
}

/**
 * Refreshes open pages after a watched `data/` file changed, and recovers the
 * writes vite's watcher drops: a save that truncates its file first is reported
 * while the file is empty — which refreshes nothing — and any write landing
 * inside the watcher's 50 ms change throttle is swallowed. The version this
 * change saw is read before its push, so the recheck catches a write that
 * landed while that push ran as well as one that followed it.
 *
 * @example
 * const update = await refreshDataFile({
 *   push: () => pushDataUpdate(hot, file),
 *   version: () => statFile(file)?.mtimeMs,
 *   announce: ({ path }) => logger.info(`data update ${path}`),
 * });
 */
export async function refreshDataFile(
  refresh: DataFileRefresh,
  schedule?: Schedule,
): Promise<DataUpdate | null> {
  const seen = refresh.version();
  const update = await refresh.push();
  if (update) refresh.announce(update);
  recheckSince(
    seen,
    () => refresh.version(),
    () => void pushLate(refresh),
    schedule,
  );
  return update;
}

async function pushLate(refresh: DataFileRefresh): Promise<void> {
  const late = await refresh.push();
  if (late) refresh.announce(late);
}
