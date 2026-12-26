import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pageReferences, type PageReferences } from "./page-references.js";
import type { DiscoveredPageEntry } from "./types.js";

/** One page's link/image references, read and parsed in a single pass. */
export interface PageReferenceScanEntry {
  readonly file: string;
  readonly references: PageReferences;
}

/**
 * Reads and parses every page's references once, shared by the link and
 * image checks so each page is parsed once per build.
 *
 * @example
 * const scan = await scanPageReferences("/site", discoverPages("/site"));
 */
export async function scanPageReferences(
  projectRoot: string,
  pages: readonly DiscoveredPageEntry[],
  onPass?: () => void,
): Promise<PageReferenceScanEntry[]> {
  return Promise.all(
    pages.map(async ({ file }) => {
      const markdown = await readFile(join(projectRoot, file), "utf8");
      const references = await pageReferences(markdown, file);
      onPass?.();
      return { file, references };
    }),
  );
}
