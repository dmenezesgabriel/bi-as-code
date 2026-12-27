import { statSync } from "node:fs";

/**
 * A file's change stamp — nanosecond mtime plus byte size — or null when the
 * path does not exist. Two reads with the same stamp see the same file
 * contents through the dev server's file-level caches.
 *
 * @example
 * fileStamp("/site/pages/a.md"); // → "1735300000123456789:128" or null
 */
export function fileStamp(path: string): string | null {
  try {
    const info = statSync(path, { bigint: true });
    return `${info.mtimeNs}:${info.size}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
