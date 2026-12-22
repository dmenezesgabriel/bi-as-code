import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCli } from "../lib/dev-server.js";
import { dryRunPack, type PackResult } from "../lib/npm-pack.js";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

/** Measured 2026-12-22 at 764,105 B packed by the release method (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): the built-in page tag list and the map module typed against it are the whole of the 2,847 B growth — `src/contract/page-tags.ts` at 2,404 B plus `src/web/src/features/pages/mdx-components.ts` at 6,617 B against the 6,617 B the map took out of `src/web/src/features/pages/markdown-page.tsx`. Before them the query console's control surface had measured 761,258 B on 2026-12-21: its state machine, module registry, shared tool action, dev MCP handlers and WebMCP tools took the tarball 5,771 B past the same day's 755,487 B measurement, which the console's route, page, table list, SQL language and capped read-only runner had set. The six pinned extension binaries live in `@biac/duckdb-extensions` and are no part of this tarball. What remains is the CLI, SPA source and two self-hosted Geist faces, including the dev MCP and WebMCP tools, with their source maps. The budget leaves room for a widget, not for a re-added `dist/web` (102 MB) or an inlined extension tree. */
const MAX_PACKED_BYTES = 767_000;
/** Measured 2026-12-22 at 2,277,655 B unpacked in 630 files by the release method: the tag list and the map module are four files past the 626 of the 2026-12-21 measurement below, and the console's five control-surface files had themselves been the growth of five files and 18,046 B past the 2,251,931 B in 621 files that the console's runner and route set. The 8,156,271 B of pinned DuckDB extensions are the opt-in package's payload now, and what remains is the CLI, SPA source and included assets. The budget keeps room for a widget, not for `dist/web` (102 MB) or a re-added extension tree. */
const MAX_UNPACKED_BYTES = 2_286_000;

/** Packages the CLI, the page pipeline and the SPA's Vite config import at run time. */
const RUNTIME_PACKAGES = [
  "@mdx-js/mdx",
  "@tailwindcss/vite",
  "@vitejs/plugin-react",
  "i18next",
  "mdast-util-mdx-jsx",
  "mdast-util-to-string",
  "react",
  "react-dom",
  "remark-gfm",
  "tailwindcss",
  "unified",
  "unist-util-visit",
  "vfile",
  "vfile-matter",
  "vite",
  "yaml",
];

interface Manifest {
  name: string;
  private?: boolean;
  bin?: Record<string, string>;
  publishConfig?: { access?: string };
  description?: string;
  keywords?: string[];
  homepage?: string;
  bugs?: { url?: string };
  author?: string;
  repository?: unknown;
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
}

function readManifest(): Manifest {
  return JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
}

/**
 * What `npm publish` would upload. `prepack` would compile `dist/` first, but
 * its banner lands on stdout ahead of the JSON, so the test builds the CLI
 * itself and packs with scripts off.
 */
function packCli(): PackResult {
  buildCli();
  return dryRunPack(REPO_ROOT);
}

describe("the published package", () => {
  let packed: PackResult;
  let packedPaths: string[];

  beforeAll(() => {
    packed = packCli();
    packedPaths = packed.files.map((file) => file.path);
  }, 120_000);

  // The registry refused the unscoped name `biac` as too similar to existing
  // packages, so the package lives under the `@biac` scope; the command it
  // installs is still `biac` (the `bin` map below).
  it("is named @biac/cli and is not private", () => {
    // Arrange
    const manifest = readManifest();

    // Assert
    expect(manifest.name).toBe("@biac/cli");
    expect(manifest.private).toBeUndefined();
    expect(manifest.repository).toBeDefined();
  });

  it("installs the biac command", () => {
    expect(readManifest().bin).toEqual({ biac: "bin/biac" });
  });

  // A scoped package is restricted by default; without this, `npm publish`
  // from the release workflow fails with a 402.
  it("publishes publicly", () => {
    expect(readManifest().publishConfig).toEqual({ access: "public" });
  });

  it("compiles the CLI before every pack", () => {
    expect(readManifest().scripts["prepack"]).toBe("pnpm build:cli");
  });

  it("declares every package the CLI and the SPA config import as a dependency", () => {
    // Arrange
    const declared = Object.keys(readManifest().dependencies);

    // Assert
    expect(declared).toEqual(expect.arrayContaining(RUNTIME_PACKAGES));
  });

  it("describes itself for the npm page", () => {
    // Arrange
    const manifest = readManifest();

    // Assert
    expect(manifest.description).toMatch(/\S/);
    expect(manifest.keywords?.length).toBeGreaterThan(0);
    expect(manifest.homepage).toMatch(/^https:\/\//);
    expect(manifest.bugs?.url).toMatch(/^https:\/\//);
    expect(manifest.author).toMatch(/\S/);
  });

  // NOTICE carries the attribution the ported code's licenses and Apache-2.0
  // section 4(d) require to travel with every copy; npm adds README and
  // LICENSE on its own but not NOTICE.
  it.each([
    "README.md",
    "LICENSE",
    "NOTICE",
    "bin/biac",
    "dist/cli/main.js",
    "dist/engine/pages-plugin.js",
    "dist/engine/duckdb-extensions.js",
    "src/web/vite.config.ts",
    "src/web/vite-plugins/chart-source-fixes.ts",
    "src/web/index.html",
  ])("ships %s", (path) => {
    expect(packedPaths).toContain(path);
  });

  it.each([
    /^dist\/web\//,
    /^dist\/storybook\//,
    /^duckdb-extensions\//,
    /^packages\//,
    /^test\//,
    /^maintainer\//,
    /^data\//,
    /^src\/web\/\.storybook\//,
    /^src\/web\/package\.json$/,
    /\.stories\.tsx$/,
    /\.test\.tsx?$/,
    /\.fixture\.tsx?$/,
    /\.mdx$/,
  ])("leaves out %s", (pattern) => {
    expect(packedPaths.filter((path) => pattern.test(path))).toEqual([]);
  });

  it("stays inside the size budget", () => {
    expect(packed.size).toBeLessThanOrEqual(MAX_PACKED_BYTES);
    expect(packed.unpackedSize).toBeLessThanOrEqual(MAX_UNPACKED_BYTES);
  });
});
