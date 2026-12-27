import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { build as viteBuild, type Plugin } from "vite";
import { brandCss } from "./brand-css.js";
import type { ProjectConfig } from "./types.js";

/**
 * Vendor chunk groups for the prebuilt SPA shell. Each heavy library family
 * ships as its own cacheable chunk instead of sitting in the entry: ECharts
 * and zrender (the chart engine), DuckDB-WASM and Arrow (the query engine),
 * and React with the router.
 */
const SPA_VENDOR_CHUNKS = [
  { name: "echarts", test: /node_modules[\\/](echarts|zrender)[\\/]/ },
  {
    name: "duckdb",
    test: /node_modules[\\/](@duckdb|apache-arrow|flatbuffers)[\\/]/,
  },
  {
    name: "react-vendor",
    test: /node_modules[\\/](react|react-dom|scheduler|@tanstack)[\\/]/,
  },
  { name: "effect", test: /node_modules[\\/]effect[\\/]/ },
  {
    name: "ui-vendor",
    test: /node_modules[\\/](@base-ui|lucide-react|clsx|tailwind-merge)[\\/]/,
  },
];

/** Bump when the shell's cache layout or runtime contract changes. */
const SHELL_FORMAT_VERSION = "shell-v1";

const IGNORED_FILE = /\.(test|stories|fixture)\.[cm]?[jt]sx?$/;
const IGNORED_DIRS = new Set([".storybook", "node_modules"]);

const ENGINE_ASSET_FILE =
  /^assets\/(duckdb-(?:mvp|eh)|duckdb-browser-(?:mvp|eh)\.worker)-[^/]+(\.wasm|\.js)$/;

export interface ShellBuildOptions {
  /** Absolute path to `src/web/vite.config.ts`. */
  readonly webConfig: string;
  /** The project's normalized `base` path. */
  readonly base: string;
  /** Whether the project installs `@biac/duckdb-extensions`. */
  readonly bundledExtensions: boolean;
}

export interface ShellArtifacts {
  /** Directory holding `index.html`, `favicon.svg` and `assets/`. */
  readonly dir: string;
  /** DuckDB wasm/worker asset names, keyed by their bare import filename. */
  readonly engineAssets: ReadonlyMap<string, string>;
}

/**
 * Computes the shell cache key from every input that can change the shell
 * bytes: `src/web` and `src/contract` source files, the CLI's declared
 * dependency versions, `base`, and the bundled-extensions define.
 *
 * @example
 * await shellCacheKey({ webConfig, base: "/", bundledExtensions: true });
 */
export async function shellCacheKey(
  options: ShellBuildOptions,
): Promise<string> {
  const webDir = dirname(options.webConfig);
  const cliRoot = dirname(dirname(webDir));
  const hash = createHash("sha256");
  hash.update(SHELL_FORMAT_VERSION);
  hash.update(`\0base=${options.base}`);
  hash.update(`\0extensions=${String(options.bundledExtensions)}`);
  await hashFiles(hash, webDir);
  await hashFiles(hash, join(cliRoot, "src/contract"));
  hash.update(await readFile(join(cliRoot, "package.json"), "utf8"));
  return hash.digest("hex");
}

async function hashFiles(
  hash: ReturnType<typeof createHash>,
  root: string,
): Promise<void> {
  const files = await listFiles(root);
  for (const file of files) {
    const rel = relative(root, file).replace(/\\/g, "/");
    if (IGNORED_FILE.test(rel)) continue;
    hash.update(`\0file=${rel}\0`);
    hash.update(await readFile(file));
  }
}

async function listFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files.sort();
}

/**
 * The user-level shell cache root: `BIAC_CACHE_DIR` when set, otherwise
 * `$XDG_CACHE_HOME/biac` or `~/.cache/biac`.
 */
function shellCacheRoot(): string {
  const configured = process.env.BIAC_CACHE_DIR;
  if (configured !== undefined && configured !== "") return configured;
  const xdg = process.env.XDG_CACHE_HOME;
  const base =
    xdg !== undefined && xdg !== "" ? xdg : join(homedir(), ".cache");
  return join(base, "biac");
}

/**
 * Returns the cached prebuilt shell for these inputs, building it into the
 * cache when absent. A concurrent builder races via an atomic directory
 * rename: whoever wins, both callers read the same complete directory.
 *
 * @example
 * const shell = await ensureShell({ webConfig, base: config.base, bundledExtensions });
 */
export async function ensureShell(
  options: ShellBuildOptions,
): Promise<ShellArtifacts> {
  const key = await shellCacheKey(options);
  const cacheDir = join(shellCacheRoot(), "shell", key);
  if (!existsSync(join(cacheDir, "index.html"))) {
    await buildShellToCache(options, cacheDir);
  }
  return {
    dir: cacheDir,
    engineAssets: await engineAssetsOf(cacheDir),
  };
}

async function buildShellToCache(
  options: ShellBuildOptions,
  cacheDir: string,
): Promise<void> {
  const parent = dirname(cacheDir);
  await mkdir(parent, { recursive: true });
  const tempDir = await mkdtemp(join(parent, ".tmp-"));
  const outDir = join(tempDir, "out");
  try {
    const webDir = dirname(options.webConfig);
    await viteBuild({
      configFile: options.webConfig,
      base: options.base,
      plugins: [shellEntryPlugin(webDir)],
      define: {
        "import.meta.env.BIAC_DUCKDB_EXTENSIONS": JSON.stringify(
          options.bundledExtensions,
        ),
      },
      resolve: { dedupe: ["react", "react-dom"] },
      build: {
        outDir,
        emptyOutDir: true,
        rollupOptions: {
          input: join(webDir, "index.html"),
          output: {
            entryFileNames: "assets/index-[hash].js",
            chunkFileNames: "assets/[name]-[hash].js",
            assetFileNames: "assets/[name]-[hash][extname]",
            codeSplitting: { groups: SPA_VENDOR_CHUNKS },
          },
        },
      },
    });
    try {
      await rename(outDir, cacheDir);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EEXIST" && code !== "ENOTEMPTY") throw error;
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

/**
 * The shell build reuses the single `index.html` source: the dev entry
 * stays `src/main.tsx`, while this plugin swaps the HTML's module script to
 * the prebuilt shell entry during a shell build, so there is no second
 * copied HTML document to drift from the first.
 */
function shellEntryPlugin(webDir: string): Plugin {
  const devEntry = join(webDir, "src", "main.tsx");
  const shellEntry = join(webDir, "src", "shell-main.tsx");
  return {
    name: "biac:shell-entry",
    enforce: "pre",
    resolveId(source) {
      if (source === "/src/main.tsx" || source === devEntry) return shellEntry;
      return undefined;
    },
  };
}

async function engineAssetsOf(shellDir: string): Promise<Map<string, string>> {
  const assets: Map<string, string> = new Map();
  const assetsDir = join(shellDir, "assets");
  if (!existsSync(assetsDir)) return assets;
  for (const name of await readdir(assetsDir)) {
    const match = ENGINE_ASSET_FILE.exec(`assets/${name}`);
    if (match === null) continue;
    assets.set(`${match[1]}${match[2]}`, `assets/${name}`);
  }
  return assets;
}

/**
 * Copies the cached shell's assets into a project's output and writes the
 * project-templated `index.html` (theme default + brand stylesheet). Files
 * are copied rather than hardlinked so a user editing `build/` cannot
 * mutate the shared cache. The shell's assets are not rewritten or
 * minified here: the project build only emitted its own chunks beside them.
 *
 * @example
 * await materializeShell(shell, outDir, config);
 */
export async function materializeShell(
  shell: ShellArtifacts,
  outDir: string,
  config: Pick<ProjectConfig, "theme" | "brand">,
): Promise<void> {
  const assetsDir = join(outDir, "assets");
  await mkdir(assetsDir, { recursive: true });
  for (const name of await readdir(join(shell.dir, "assets"))) {
    await copyFile(join(shell.dir, "assets", name), join(assetsDir, name));
  }
  const favicon = join(shell.dir, "favicon.svg");
  if (existsSync(favicon)) {
    await copyFile(favicon, join(outDir, "favicon.svg"));
  }
  const shellHtml = await readFile(join(shell.dir, "index.html"), "utf8");
  await writeFile(
    join(outDir, "index.html"),
    templateShellHtml(shellHtml, config),
  );
}

/**
 * Injects the project's theme default and brand stylesheet into the cached
 * shell's index.html at the same positions the pages plugin used: the theme
 * script first in `<head>` (before the pre-paint script runs) and the brand
 * `<style>` first in `<body>`.
 */
export function templateShellHtml(
  shellHtml: string,
  config: Pick<ProjectConfig, "theme" | "brand">,
): string {
  const themeScript = `<script>globalThis.__BIAC_THEME__=${JSON.stringify(config.theme)};</script>`;
  let html = shellHtml.replace("<head>", () => `<head>\n    ${themeScript}`);
  const css = brandCss(config.brand);
  if (css !== "") {
    html = html.replace("<body>", () => `<body>\n    <style>${css}</style>`);
  }
  return html;
}
