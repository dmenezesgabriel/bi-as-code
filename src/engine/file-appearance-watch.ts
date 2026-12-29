import { watch } from "node:fs";

/** What one directory watch reports about, and what to run when it changes. */
export interface FileAppearanceOptions {
  /** The directory the file lives in — an existing path, watched itself. */
  readonly dir: string;
  /** The file's name inside `dir`; it may not exist yet. */
  readonly file: string;
  /** Runs on every appearance or disappearance of `file`. */
  readonly onChange: () => void;
}

/**
 * Reports `file` appearing or disappearing in `dir` through a directory watch,
 * installed synchronously: a watch on a path that does not exist yet is
 * registered asynchronously and loses a creation that lands first.
 *
 * @example
 * const stop = watchFileAppearance({ dir, file: "translations.yaml", onChange });
 */
export function watchFileAppearance({
  dir,
  file,
  onChange,
}: FileAppearanceOptions): () => void {
  const watcher = watch(dir, { persistent: false }, (event, changed) => {
    // A rename is the file appearing or going; edits are the module watcher's.
    if (event !== "rename") return;
    if (changed && changed.toString() !== file) return;
    onChange();
  });
  return () => watcher.close();
}
