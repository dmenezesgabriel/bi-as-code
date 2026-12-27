import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { build as viteBuild, type Plugin } from "vite";
import { loadBiacConfig } from "../../engine/biac-config.js";
import {
  createPagePipelineJournal,
  type PagePipelineCounts,
} from "../../engine/page-pipeline-journal.js";
import { pagesPlugin } from "../../engine/pages-plugin.js";
import {
  widgetEntrySource,
  widgetExportsFromPages,
  type ExportedWidgetModule,
} from "../../engine/widget-exports.js";
import { resolveProjectRoot, WEB_CONFIG } from "./web-project.js";

export interface BuildOptions {
  /** Directory containing `pages/`; defaults to the current directory. */
  projectRoot: string;
}

export interface BuildRunOptions {
  /**
   * Counters for one build's page pipeline passes. Tests pass a fresh block
   * to assert each page compiles once and references are parsed once.
   */
  readonly counts?: PagePipelineCounts;
}

/**
 * Specialized ECharts modules that register on demand. They stay out of the
 * base `echarts` vendor chunk so a cartesian-only page never fetches them; the
 * dynamic registration chunk that imports one carries it instead.
 */
const SPECIALTY_CHART_MODULES: readonly RegExp[] = [
  /[\\/]echarts[\\/]lib[\\/]chart[\\/](?:pie|funnel|treemap|sankey|candlestick|heatmap|map|radar|custom)[\\/]/,
  /[\\/]echarts[\\/]lib[\\/]component[\\/](?:calendar|geo|radar|polar|visualMap|timeline)[\\/]/,
  /[\\/]echarts[\\/]lib[\\/]coord[\\/](?:calendar|geo|radar|polar)[\\/]/,
  /[\\/]echarts[\\/]lib[\\/]layout[\\/]barPolar/,
  /[\\/]echarts[\\/]lib[\\/]renderer[\\/]installSVGRenderer/,
  /[\\/]zrender[\\/]lib[\\/]svg[\\/]/,
];

const ECHARTS_MODULE = /node_modules[\\/](?:echarts|zrender)[\\/]/;

function isBaseEchartsModule(id: string): boolean {
  return (
    ECHARTS_MODULE.test(id) &&
    !SPECIALTY_CHART_MODULES.some((pattern) => pattern.test(id))
  );
}

/**
 * Vendor chunk groups for the SPA build. Each heavy library family ships as
 * its own cacheable chunk instead of sitting in the entry: ECharts and
 * zrender's shared base, DuckDB-WASM and Arrow (the query engine), and React
 * with the router. ECharts' specialty chart families are excluded from the
 * base group so they stay in their on-demand registration chunks; a chart-free
 * page transfers no chart engine and the entry stays small enough to parse
 * quickly.
 *
 * These are passed to the SPA build alone, not the shared Vite config: the
 * exported widget module is a library build that must stay one file plus the
 * engine's assets (ADR-0039), and a config-level split would apply to it too.
 */
const SPA_VENDOR_CHUNKS = [
  { name: "echarts", test: isBaseEchartsModule },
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

export function parseBuildArgs(args: string[]): BuildOptions {
  const { positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {},
  });
  return { projectRoot: resolveProjectRoot("build", positionals) };
}

/**
 * Bundles `projectRoot`'s pages into a static SPA under `<projectRoot>/build`,
 * emptied first so a removed page never lingers in the output. Every manifest
 * route gets its own byte-identical copy of the shell at
 * `build/<route>/index.html` (plus `build/404.html`), so a static host with
 * no rewrite rule answers every deep link. Pages that carry `export="name"`
 * widget tags also get one self-contained ES module each under
 * `build/widgets/` — a library-mode build of the web mount entry with the
 * widget's spec baked, for a host page on another origin to import.
 *
 * @example
 * // in main.ts: case "build": await build(["site"]);
 */
export async function build(
  args: string[],
  runOptions: BuildRunOptions = {},
): Promise<void> {
  const { projectRoot } = parseBuildArgs(args);
  const outDir = join(projectRoot, "build");
  // The SPA build compiles every page first: a page that fails — an invalid
  // export included, the sweep runs in every compile — fails here, where
  // vite's build error names the page. The export sweep runs after, on
  // pages that already compiled clean, so its own errors (a name declared
  // by two pages) are the only ones it can raise.
  // `base` is deploy config the pages plugin never reads (ADR-0029): vite
  // prepends it to every asset URL in index.html and bakes it as
  // import.meta.env.BASE_URL. `biac dev` stays at "/" — the prefix only
  // exists on a static host.
  const config = await loadBiacConfig(projectRoot);
  const journal = createPagePipelineJournal(runOptions.counts);
  const engineAssets = new Map<string, string>();
  await productionBuild(async () => {
    await viteBuild({
      configFile: WEB_CONFIG,
      base: config.base,
      plugins: [
        captureEngineAssetsPlugin(engineAssets),
        ...pagesPlugin(projectRoot, journal),
      ],
      build: {
        outDir,
        emptyOutDir: true,
        rollupOptions: {
          output: { codeSplitting: { groups: SPA_VENDOR_CHUNKS } },
        },
      },
    });
    const modules = widgetExportsFromPages(
      journal.compiledPages.values(),
      config,
    );
    if (modules.length > 0) {
      await buildWidgetModules(modules, outDir, engineAssets);
    }
    console.log(`biac build — wrote ${outDir}`);
    for (const module of modules) {
      const file = join(outDir, "widgets", `${module.name}.js`);
      console.log(`Widget module: ${file}`);
    }
  });
}

/**
 * Runs the build with `NODE_ENV=production`, whatever the caller's
 * environment says. It is the variable vite resolves a package's
 * `development`/`production` export conditions from
 * (`isProduction = process.env.NODE_ENV === "production"`), so a build
 * started under a test runner would otherwise ship react's development
 * entry — 230 kB more of a slower, warning-laden React, and a different
 * artifact from the one a release produces.
 *
 * @example
 * await productionBuild(() => viteBuild({ configFile: WEB_CONFIG }));
 */
async function productionBuild(run: () => Promise<void>): Promise<void> {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

/**
 * The library-mode build emitting one module per export beside the SPA.
 * `emptyOutDir: false` keeps the SPA's output; the duckdb wasm and worker
 * imports resolve to the SPA's already-emitted files, so the 74 MB is not
 * read, hashed and written a second time (ADR-0039). The chart registration
 * is swapped for the exportable families' slim one. `base: ""` is vite's
 * relative-base build: every asset URL in the module becomes
 * `new URL("<relative-to-the-module>", import.meta.url).href`, so it resolves
 * against the publishing origin (wherever the module is served from), never
 * the host page's.
 *
 * The baked entries are real temp files, not virtual modules: rolldown
 * resolves lib entries against the root before plugins see them, so a
 * `virtual:` entry id never reaches a plugin's resolveId (measured on
 * vite 8.2.2 — the entry failed UNRESOLVED_ENTRY with the root prepended).
 */
async function buildWidgetModules(
  modules: readonly ExportedWidgetModule[],
  outDir: string,
  engineAssets: ReadonlyMap<string, string>,
): Promise<void> {
  const webDir = dirname(WEB_CONFIG);
  const entriesDir = mkdtempSync(join(tmpdir(), "biac-widget-entries-"));
  try {
    const entry = Object.fromEntries(
      modules.map((module) => {
        const source = widgetEntrySource(module, {
          mountWidget: join(
            webDir,
            "src/features/widget-module/mount-widget.tsx",
          ),
          moduleRuntime: join(
            webDir,
            "src/features/widget-module/module-runtime.ts",
          ),
        });
        const file = join(entriesDir, `${module.name}.js`);
        writeFileSync(file, source);
        return [module.name, file];
      }),
    );
    await viteBuild({
      configFile: WEB_CONFIG,
      base: "",
      plugins: [
        slimWidgetChartsPlugin(webDir),
        reuseEngineAssetsPlugin(engineAssets),
      ],
      // vite's definePlugin skips the process.env defines in a lib build
      // (a library's consumer is supposed to supply them) — this module
      // ships to browsers where `process` does not exist, so the SPA
      // build's own replacements are mirrored here: react-dom's interop
      // reads process.env.NODE_ENV at module scope and would crash on
      // import otherwise. Production unconditionally: the module is a
      // build artifact, and inheriting the environment's NODE_ENV would
      // bake react's development build whenever the CLI runs under a test
      // runner.
      define: {
        "process.env.NODE_ENV": '"production"',
        "global.process.env.NODE_ENV": '"production"',
        "globalThis.process.env.NODE_ENV": '"production"',
        "process.env": "{}",
        "global.process.env": "{}",
        "globalThis.process.env": "{}",
      },
      build: {
        outDir,
        emptyOutDir: false,
        assetsDir: "assets",
        lib: { entry, formats: ["es"] },
        rollupOptions: {
          output: {
            entryFileNames: "widgets/[name].js",
            chunkFileNames: "widgets/[name]-[hash].js",
            // The engine's wasm and workers are the SPA build's own files
            // (`?url&no-inline` in `src/web/src/features/data/bundles.ts`
            // keeps them as files). Lib mode's default `[name][extname]`
            // would emit a second, unhashed copy of each 35 MB bundle; this
            // formula renders the SPA's fingerprinted names, so the module
            // resolves to the files already on the host, byte for byte.
            assetFileNames: "assets/[name]-[hash][extname]",
          },
        },
      },
    });
  } finally {
    rmSync(entriesDir, { recursive: true, force: true });
  }
}
const ENGINE_ASSET_FILE =
  /^assets\/(duckdb-(?:mvp|eh)|duckdb-browser-(?:mvp|eh)\.worker)-[^/]+(\.wasm|\.js)$/;

/** Records the SPA's emitted duckdb wasm/worker file names for the widget build to reference. */
function captureEngineAssetsPlugin(assets: Map<string, string>): Plugin {
  return {
    name: "biac:engine-assets",
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        const match = ENGINE_ASSET_FILE.exec(fileName);
        if (match === null) continue;
        assets.set(`${match[1]}${match[2]}`, fileName);
      }
    },
  };
}

const DUCKDB_ASSET_IMPORT =
  /^@duckdb\/duckdb-wasm\/dist\/(duckdb-(?:mvp|eh)\.wasm|duckdb-browser-(?:mvp|eh)\.worker\.js)(?:\?.*)?$/;

const ENGINE_VIRTUAL_PREFIX = "\0biac:widget-engine/";

/** Resolves the widget build's engine imports to the SPA's already-emitted asset files. */
function reuseEngineAssetsPlugin(assets: ReadonlyMap<string, string>): Plugin {
  return {
    name: "biac:widget-engine-assets",
    enforce: "pre",
    resolveId(source) {
      const match = DUCKDB_ASSET_IMPORT.exec(source);
      if (match === null || !assets.has(match[1]!)) return;
      return `${ENGINE_VIRTUAL_PREFIX}${match[1]}`;
    },
    load(id) {
      if (!id.startsWith(ENGINE_VIRTUAL_PREFIX)) return;
      const fileName = assets.get(id.slice(ENGINE_VIRTUAL_PREFIX.length));
      if (fileName === undefined) return;
      return engineAssetModule(fileName);
    },
  };
}

function engineAssetModule(fileName: string): string {
  // Bind the URL to a variable so vite's asset plugin leaves it alone:
  // the file already exists in build/assets from the SPA build.
  const relativeAsset = `../${fileName}`;
  return `const asset = ${JSON.stringify(relativeAsset)};\nexport default new URL(asset, import.meta.url).href;\n`;
}

/** Swaps the full chart registration for the exportable families' slim one in the widget build. */
function slimWidgetChartsPlugin(webDir: string): Plugin {
  const slimRegistration = join(
    webDir,
    "src/features/widgets/charts/register-exported-charts.ts",
  );
  return {
    name: "biac:widget-chart-registration",
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== "./register-charts") return;
      return isChartModuleImporter(importer) ? slimRegistration : undefined;
    },
  };
}

function isChartModuleImporter(importer: string | undefined): boolean {
  if (importer === undefined) return false;
  return importer
    .replace(/\\/g, "/")
    .endsWith("/features/widgets/charts/echart.tsx");
}
