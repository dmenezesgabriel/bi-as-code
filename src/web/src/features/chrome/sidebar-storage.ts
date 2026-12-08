/**
 * Sidebar chrome persistence, on `sessionStorage` — the tab keeps the
 * user's arrangement, a fresh tab falls back to defaults (Observable
 * Framework stores its sidebar state the same way). Reads and writes go
 * through the guarded store, so a private mode or a hand-edited value never
 * breaks the shell.
 */
import { browserSession } from "../../lib/safe-storage";

const DESKTOP_OPEN_KEY = "biac.sidebar.open";
const DIR_OPEN_KEY = "biac.sidebar.dirs";

/**
 * The user's explicit desktop show/hide choice, or null for "auto"
 * (visible — the desktop default). Mobile drawer state is intentionally
 * ephemeral and never touches this key.
 */
export function readDesktopOpen(): boolean | null {
  const raw = browserSession.read(DESKTOP_OPEN_KEY);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return null;
}

export function writeDesktopOpen(open: boolean): void {
  browserSession.write(DESKTOP_OPEN_KEY, String(open));
}

/**
 * Per-directory open overrides keyed by `NavDirectory.id` — a stable slug,
 * unlike the reference's summary-text key which breaks on renames.
 * Directories absent from the map fall back to "open iff they contain the
 * active page".
 */
export function readDirOpenMap(): Record<string, boolean> {
  const raw = browserSession.read(DIR_OPEN_KEY);
  if (raw === null) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      return {};
    return parsed as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function writeDirOpen(id: string, open: boolean): void {
  // A refused write leaves the directory arrangement working for the
  // session; it just doesn't survive the tab.
  browserSession.write(
    DIR_OPEN_KEY,
    JSON.stringify({ ...readDirOpenMap(), [id]: open }),
  );
}
