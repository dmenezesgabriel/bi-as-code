import type { ViteDevServer } from "vite";

type DependencyOptimizer = NonNullable<
  ViteDevServer["environments"]["client"]["depsOptimizer"]
>;

/**
 * Resolves once the dev server can serve a page without booting its dependency
 * optimizer first: the dependency scanner has finished and its first optimize
 * batch is committed to `_metadata.json`.
 *
 * A cold server otherwise advertises its URL with nothing optimized, and the
 * browser's first page request pays the scan and the bundle — measured 2026-12-29
 * on a starved 8-core host: the URL printed at 18.4 s and the docs page painted
 * at 65.6 s, all of it the optimize pass, against 1.1 s on a warm cache. The
 * scanner's set is only optimized at boot when `optimizeDeps.holdUntilCrawlEnd`
 * is off (`src/web/vite.config.ts`); Vite's own default waits for a browser to
 * crawl the graph, which is the request this wait exists to spare.
 *
 * Returns `true` when a batch was in flight and is now committed, so the caller
 * can tell a cold start (which it may announce) from a warm one.
 *
 * @example
 * await server.listen();
 * const warmed = await awaitFirstDependencyOptimization(server);
 * if (warmed) console.log("biac dev — dependencies optimized");
 * server.printUrls();
 */
export async function awaitFirstDependencyOptimization(
  server: ViteDevServer,
): Promise<boolean> {
  const optimizer = server.environments.client.depsOptimizer;
  if (!optimizer) return false;
  await optimizer.scanProcessing;
  const pending = pendingBatches(optimizer);
  await Promise.all(pending);
  return pending.length > 0;
}

/**
 * The optimize batches still processing, as the metadata exposes them: every
 * discovered dependency carries the promise of the batch it belongs to, which
 * resolves when that batch is written. A cache hit discovers nothing.
 */
function pendingBatches(optimizer: DependencyOptimizer): Promise<void>[] {
  return Object.values(optimizer.metadata.discovered)
    .map((dependency) => dependency.processing)
    .filter(
      (processing): processing is Promise<void> => processing !== undefined,
    );
}
