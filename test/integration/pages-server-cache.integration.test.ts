import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEV_IMMUTABLE_CACHE_CONTROL } from "@/engine/dev-cache-headers.js";
import {
  listenPagesServer,
  makePagesServer,
} from "../lib/pages-vite-server.js";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../lib/temp-project.js";
import { committedConfigHash, tempDirCount } from "../lib/vite-dep-cache.js";

afterEach(() => {
  cleanupProjects();
});

describe("an in-process pages test server", () => {
  it("leaves the shared dep cache as biac dev wrote it", async () => {
    // Arrange
    const tempDirsBefore = tempDirCount();
    const hashBefore = committedConfigHash();
    const root = makeTempProject("biac-pages-cache-");
    writeProjectFile(root, "pages/index.md", "# Hi\n");

    // Act
    const dev = await makePagesServer(root);
    await dev.transformRequest(`/@fs${join(root, "pages/index.md")}`);
    await dev.close();

    // Assert
    expect(tempDirCount()).toBe(tempDirsBefore);
    expect(committedConfigHash()).toBe(hashBefore);
  });

  it("serves a node_modules worker script with the immutable cache header", async () => {
    // Arrange
    const root = makeTempProject("biac-pages-worker-cache-");
    writeProjectFile(root, "pages/index.md", "# Hi\n");
    const worker = join(
      root,
      "node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js",
    );
    writeProjectFile(
      root,
      "node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js",
      "self.onmessage = () => {};\n",
    );
    const dev = await makePagesServer(root);
    const { url, close } = await listenPagesServer(dev);

    // Act
    const response = await fetch(`${url}/@fs${worker}?no-inline`);

    // Assert
    expect(response.ok).toBe(true);
    expect(response.headers.get("cache-control")).toBe(
      DEV_IMMUTABLE_CACHE_CONTROL,
    );
    await close();
  });
});
