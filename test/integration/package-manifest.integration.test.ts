import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCli } from "../lib/dev-server.js";
import { dryRunPack, type PackResult } from "../lib/npm-pack.js";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

/** Measured 2027-01-01 at 821,821 B packed in 700 files by the release method (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): origin/master's security pass and this slice's commits took the tarball 5,485 B past the 816,336 B below, still inside the existing 823,000 B ceiling. Measured 2026-12-27 at 816,336 B packed in 693 files by the release method (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): static-host compression (`dist/cli/serve-compression.js` and its map) and on-demand chart registration (twelve family registration modules, `chart-registration.ts` and the changed chart modules with their maps) added 15 files and 10,873 B packed to the 805,463 B measured earlier the same day, where the single-pass build, per-page tables, lazy runtime/charts and dev caches added 22 files and 16,618 B packed to the 788,845 B measured 2026-12-23, where the include stage's three modules and the dev agent's two component tools over the project catalog, with their source maps, took the tarball 6,741 B past the 782,104 B the call-site contract measured earlier the same day, which added `dist/engine/component-call-site.js`, `dist/engine/page-query-names.js` and `dist/engine/sql-literal-position.js` with their source maps, 7,159 B past the 774,945 B measured 2026-12-22, where (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): the component expansion stage added `dist/engine/component-expansion.js` and its source map, 6,590 B past the 768,355 B the include stage's single expander measured the same day, which had replaced `dist/engine/remark-partial.js` and `dist/engine/partial-files.js` with `dist/engine/remark-includes.js` and `dist/engine/includes.js`, 1,281 B less than the 769,636 B the project component registry's discovery layer measured the same day, which was the whole of the 5,531 B growth over the 764,105 B the built-in page tag list and the map module typed against it measured. Before the tag list, the query console's control surface had measured 761,258 B on 2026-12-21: its state machine, module registry, shared tool action, dev MCP handlers and WebMCP tools took the tarball 5,771 B past the same day's 755,487 B measurement, which the console's route, page, table list, SQL language and capped read-only runner had set. The six pinned extension binaries live in `@biac/duckdb-extensions` and are no part of this tarball. What remains is the CLI, SPA source and two self-hosted Geist faces, including the dev MCP and WebMCP tools, with their source maps. The budget leaves room for a widget, not for a re-added `dist/web` (102 MB) or an inlined extension tree. */
const MAX_PACKED_BYTES = 823_000;
/** Measured 2026-12-27 at 2,501,285 B unpacked in 693 files by the release method (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): static-host compression and on-demand chart registration added 15 files and 32,915 B unpacked to the 2,468,370 B in 678 files measured earlier the same day, where the dev page scan caches added `dist/engine/file-stamp.js` and `dist/engine/page-scan-cache.js` with their source maps, 11,175 B above the 2,457,195 B in 674 files measured for the single-pass build, per-page tables, lazy runtime/charts and dev caches (22 files and 72,087 B unpacked / 16,618 B packed over the 2,385,108 B in 652 files measured 2026-12-23, where the include stage's three modules in place of the two it replaced, and the dev agent's two component tools, are six files and 9,454 B above the 2,375,654 B in 646 files the page's own ESM bindings module measured earlier the same day, where that module and its declaration and source maps are four files and 14,549 B above the 2,361,105 B in 642 files measured the same day, where the call-site contract's three modules and their source maps were six files and 34,883 B above the 2,326,222 B in 636 files measured 2026-12-22, where the component expansion stage's module and its source map are two files and 27,904 B above the 634 files and 2,298,318 B the include stage's single expander measured the same day, which emitted one module in place of two, four files and 4,003 B below the 638 files and 2,302,321 B the component registry's discovery layer measured the same day, whose four new modules and their source maps were themselves eight files and 23,293 B of the 24,666 B past the 630 files and 2,277,655 B that the tag list measured, four files past the 626 of the 2026-12-21 measurement below, and the console's five control-surface files had themselves been the growth of five files and 18,046 B past the 2,251,931 B in 621 files that the console's runner and route set). The 8,156,271 B of pinned DuckDB extensions are the opt-in package's payload now, and what remains is the CLI, SPA source and included assets. The budget keeps room for a widget, not for `dist/web` (102 MB) or a re-added extension tree. */
/** Measured 2027-01-01 at 2,515,350 B unpacked in 700 files by the release method (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): origin/master with the opengrep changes measured 2,511,825 B unpacked, 3,923 B over the 2,507,902 B measured 2026-12-29, and this slice's changes add the remaining 3,525 B. The budget keeps room for a widget, so it moves by the measured 7,448 B growth, from 2,512,000 B rounded up to 2,520,000 B. Measured 2026-12-29 at 2,507,902 B unpacked in 698 files by the release method (`pnpm build:cli` then `npm pack --dry-run --json --ignore-scripts`): the translations file's appearance watch (`dist/engine/file-appearance-watch.js` and its map) took the tarball 1,593 B past the previous release-method measurement, on top of the data-file recheck modules. */
const MAX_UNPACKED_BYTES = 2_520_000;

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
