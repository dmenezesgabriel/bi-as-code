import { statSync, watch } from "node:fs";
import { join } from "node:path";

/** What one watch reports about, and what to run when it appears or goes. */
export interface FileAppearanceOptions {
  /** The directory the file lives in — an existing path, watched itself. */
  readonly dir: string;
  /** The file's name inside `dir`; it may not exist yet. */
  readonly file: string;
  /** Runs on every appearance or disappearance of `file`. */
  readonly onChange: () => void;
}

/** Presence plus identity of one file, or `"absent"`. */
function signatureOf(path: string): string {
  try {
    const stats = statSync(path);
    return `${stats.mtimeMs}:${stats.size}`;
  } catch {
    return "absent";
  }
}

/**
 * Reports the watched file appearing or disappearing in `dir`, through a
 * directory watch installed synchronously. A watch registered for a path that
 * does not exist yet is installed asynchronously — chokidar watches its
 * parent, and a creation that lands before that watch is ready is never
 * reported — so the appearance of `translations.yaml` needs the directory,
 * not the absent path.
 *
 * A rename event for the named file is the appearance or the deletion; a
 * content change is left to the module watcher, which hot-updates instead of
 * reloading. A platform that reports no file name falls back to comparing the
 * file's signature, the only signal it offers.
 *
 * @example
 * const stop = watchFileAppearance({ dir: root, file: "translations.yaml", onChange: reload });
 * // later
 * stop();
 */
export function watchFileAppearance({
  dir,
  file,
  onChange,
}: FileAppearanceOptions): () => void {
  const path = join(dir, file);
  let signature = signatureOf(path);
  const watcher = watch(dir, { persistent: false }, (event, changed) => {
    const name = changed?.toString();
    if (name && name !== file) return;
    if (name && event !== "rename") return;
    const next = signatureOf(path);
    if (next === signature) return;
    signature = next;
    onChange();
  });
  return () => watcher.close();
}
