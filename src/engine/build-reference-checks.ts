import { join } from "node:path";
import {
  assertNoBrokenImages,
  brokenImagesOfReferences,
  servedDataPaths,
} from "./image-sources.js";
import {
  assertNoBrokenLinks,
  brokenLinksOfReferences,
} from "./internal-links.js";
import type { PagePipelineCounts } from "./page-pipeline-journal.js";
import { scanPageReferences } from "./page-reference-scan.js";
import type { DataLoaderInterpreters, DiscoveredPageEntry } from "./types.js";

/**
 * Fails the build on any broken internal link or image, reading and parsing
 * each page's references once for both checks. Links are reported before
 * images, exactly as when the two checks ran separately.
 *
 * @example
 * await assertPageReferencesResolve(root, DEFAULT_INTERPRETERS, discoverPages(root));
 */
export async function assertPageReferencesResolve(
  projectRoot: string,
  interpreters: DataLoaderInterpreters,
  pages: readonly DiscoveredPageEntry[],
  counts?: PagePipelineCounts,
): Promise<void> {
  const served = servedDataPaths(join(projectRoot, "data"), interpreters);
  const routes = new Set(pages.map((page) => page.route));
  const scan = await scanPageReferences(projectRoot, pages, () => {
    if (counts !== undefined) counts.referencePasses += 1;
  });
  const links = scan.flatMap(({ file, references }) =>
    brokenLinksOfReferences(file, references, routes),
  );
  assertNoBrokenLinks(links);
  const images = scan.flatMap(({ file, references }) =>
    brokenImagesOfReferences(file, references, served),
  );
  assertNoBrokenImages(images);
}
