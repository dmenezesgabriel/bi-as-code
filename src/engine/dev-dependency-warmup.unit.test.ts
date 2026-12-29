// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { awaitFirstDependencyOptimization } from "./dev-dependency-warmup.js";

// A root inside the repo so `react` resolves from the repo's node_modules; the
// temp dir and its dep cache are deleted after each test.
const REPO_ROOT = join(import.meta.dirname, "../..");
const CACHE_PARENT = join(REPO_ROOT, "node_modules/.cache");

const SLOW_LOAD_MS = 1500;

/** Holds the optimizer's build open so its first batch is still in flight. */
function slowOptimizerBuild() {
  return {
    name: "test:slow-optimizer-build",
    async buildStart() {
      await new Promise((resolve) => setTimeout(resolve, SLOW_LOAD_MS));
    },
  };
}

function writeProject(root: string): void {
  writeFileSync(
    join(root, "index.html"),
    '<!doctype html><html><body><script type="module" src="/main.js"></script></body></html>',
  );
  writeFileSync(join(root, "main.js"), 'import "react";\nconsole.log(1);\n');
}

interface WarmupServer {
  server: ViteDevServer;
  close(): Promise<void>;
}

async function startWarmupServer(
  root: string,
  cacheDir: string,
): Promise<WarmupServer> {
  writeProject(root);
  const server = await createServer({
    configFile: false,
    root,
    cacheDir,
    logLevel: "silent",
    server: { port: 0 },
    optimizeDeps: {
      include: ["react"],
      // The app's own setting: the scanner's set is optimized at boot, without
      // waiting for a browser to crawl the graph.
      holdUntilCrawlEnd: false,
      rolldownOptions: { plugins: [slowOptimizerBuild()] },
    },
  });
  await server.listen();
  return { server, close: () => server.close() };
}

/** The batch promises still in flight, as the metadata exposes them. */
function pendingBatches(server: ViteDevServer): Promise<void>[] {
  const metadata = server.environments.client.depsOptimizer?.metadata;
  if (!metadata) return [];
  return Object.values(metadata.discovered)
    .map((dependency) => dependency.processing)
    .filter(
      (processing): processing is Promise<void> => processing !== undefined,
    );
}

function optimizedDependencies(server: ViteDevServer): string[] {
  const metadata = server.environments.client.depsOptimizer?.metadata;
  return Object.keys(metadata?.optimized ?? {});
}

describe("awaitFirstDependencyOptimization", { timeout: 60_000 }, () => {
  const temporary: string[] = [];
  const running: WarmupServer[] = [];

  function temporaryDir(prefix: string): string {
    const directory = mkdtempSync(join(CACHE_PARENT, prefix));
    temporary.push(directory);
    return directory;
  }

  async function start(root: string, cacheDir: string): Promise<WarmupServer> {
    const started = await startWarmupServer(root, cacheDir);
    running.push(started);
    return started;
  }

  afterEach(async () => {
    while (running.length) await running.pop()?.close();
    while (temporary.length)
      rmSync(temporary.pop() as string, { recursive: true, force: true });
  });

  it("resolves only after the first optimize batch has committed", async () => {
    const root = temporaryDir("warmup-root-");
    const cacheDir = temporaryDir("warmup-cache-");
    const { server } = await start(root, cacheDir);
    expect(
      pendingBatches(server),
      "the first batch must still be in flight before the wait, or the test proves nothing",
    ).not.toEqual([]);

    await awaitFirstDependencyOptimization(server);

    expect(pendingBatches(server)).toEqual([]);
    expect(optimizedDependencies(server)).toContain("react");
  });

  it("writes the optimize metadata a warm start reads", async () => {
    const root = temporaryDir("warmup-root-");
    const cacheDir = temporaryDir("warmup-cache-");
    const { server } = await start(root, cacheDir);

    await awaitFirstDependencyOptimization(server);

    const metadata = JSON.parse(
      readFileSync(join(cacheDir, "deps/_metadata.json"), "utf8"),
    ) as { optimized: Record<string, unknown> };
    expect(Object.keys(metadata.optimized)).toContain("react");
  });

  it("resolves without work when the cache already names the dependencies", async () => {
    const root = temporaryDir("warmup-root-");
    const cacheDir = temporaryDir("warmup-cache-");
    const first = await start(root, cacheDir);
    await awaitFirstDependencyOptimization(first.server);
    await first.close();

    const second = await start(root, cacheDir);
    expect(pendingBatches(second.server)).toEqual([]);

    await expect(awaitFirstDependencyOptimization(second.server)).resolves.toBe(
      false,
    );
    expect(optimizedDependencies(second.server)).toContain("react");
  });
});
