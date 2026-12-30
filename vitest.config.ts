import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chartSourceFixes } from "./src/web/vite-plugins/chart-source-fixes.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const webAlias = {
  alias: {
    "@": path.resolve(__dirname, "./src/web/src"),
    "@contract": path.resolve(__dirname, "./src/contract"),
  },
};

// The web unit tests whose `.ts` name hides a browser dependency: they read
// `document`/`window`, `location`, storage or layout APIs, or render through
// Testing Library, CodeMirror's `EditorView` or a chart's canvas. One list
// feeds both web projects — the jsdom project includes it, the node project
// excludes it — so a DOM test added without a line here fails loudly in node
// instead of passing with its DOM reads unobserved. A `.tsx` test, `.unit` or
// `.property`, needs no line: its extension keeps it in the jsdom project.
const WEB_UNIT_DOM_TESTS = [
  "src/web/src/features/chrome/language.unit.test.ts",
  "src/web/src/features/chrome/sidebar-storage.unit.test.ts",
  "src/web/src/features/chrome/theme.unit.test.ts",
  "src/web/src/features/chrome/toc-headings.unit.test.ts",
  "src/web/src/features/chrome/use-media-query.unit.test.ts",
  "src/web/src/features/chrome/use-sidebar-visibility.unit.test.ts",
  "src/web/src/features/agent/theme-handlers.unit.test.ts",
  "src/web/src/features/data/duckdb-live.unit.test.ts",
  "src/web/src/features/data/register-source.unit.test.ts",
  "src/web/src/features/editor/page-source-language.unit.test.ts",
  "src/web/src/features/editor/editor-keymap.unit.test.ts",
  "src/web/src/features/filters/filter-url-port.unit.test.ts",
  "src/web/src/features/filters/settled-result.unit.test.ts",
  "src/web/src/features/widgets/charts/css-token-reader.unit.test.ts",
  "src/web/src/features/widgets/inputs/use-docked-dismissal.unit.test.ts",
  "src/web/src/features/widgets/inputs/use-text-draft.unit.test.ts",
  "src/web/src/features/widgets/table/save-csv.unit.test.ts",
];

// The published tarball's file list and size budget. The file packs the CLI,
// so it runs in a project of its own: scripts/gate.sh runs that project before
// the full vitest run, and the full run leaves it out with
// `--project '!package-manifest'`, so a budget overrun stops the gate early and
// the file still runs once per gate.
const PACKAGE_MANIFEST_TESTS = [
  "test/integration/package-manifest.integration.test.ts",
];

export default defineConfig({
  test: {
    // A passing run prints its summary and nothing else: `minimal` prints a
    // module or a test only once it has failed, with the default reporter's
    // full diff and stack. `--reporter=default` restores the live file tree.
    reporters: ["minimal"],
    // Half the cores, not vitest's cores-minus-one run default: jsdom
    // workers are heavy and this host runs other repos' suites alongside.
    // vitest's own VITEST_MAX_WORKERS env var overrides it.
    maxWorkers: "50%",
    coverage: {
      provider: "v8",
      // Global thresholds; `text-summary` prints the four numbers the gate is
      // judged on and `html` keeps per-file detail in coverage/ for when a
      // number needs explaining.
      reporter: ["text-summary", "html"],
      thresholds: {
        lines: 85,
        branches: 75,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          // Node-side sources only (src/cli, src/engine, and the vite
          // plugins beside src/web/vite.config.ts) — the SPA's own sources
          // under src/web/src are the web-unit project below; without this
          // exclusion the web tests run twice with the wrong `@/` alias.
          // test/lib holds measurement helpers that later specs trust, so
          // their own unit tests run here too.
          include: [
            "src/**/*.unit.test.ts",
            "src/**/*.property.test.ts",
            "test/lib/**/*.unit.test.ts",
            "test/lib/**/*.property.test.ts",
          ],
          exclude: ["src/web/src/**", "node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          // Web tests that need a DOM — every `.tsx` test and the `.ts` ones
          // listed in WEB_UNIT_DOM_TESTS. jsdom, the @testing-library default
          // environment, plus the setup file that installs its matchers and
          // layout APIs.
          name: "web-unit",
          environment: "jsdom",
          include: [
            "src/web/src/**/*.unit.test.tsx",
            "src/web/src/**/*.property.test.tsx",
            ...WEB_UNIT_DOM_TESTS,
          ],
          setupFiles: ["src/web/vitest.setup.ts"],
          // Vitest loads node_modules through node, not vite, so the chart
          // libraries are inlined for the fixes below to reach them.
          server: { deps: { inline: ["echarts", "zrender"] } },
        },
        plugins: [chartSourceFixes()],
        // The web app's `@/` alias points inside src/web/src — the root
        // alias (node-side `src/`) must not leak into web tests.
        resolve: webAlias,
      },
      {
        extends: true,
        test: {
          // Pure-Node web logic (URL/filter codecs, chart option builders,
          // cross-filter algebra): no jsdom globals and no setup file, which
          // is most of this tier's per-file cost.
          name: "web-unit-node",
          environment: "node",
          include: [
            "src/web/src/**/*.unit.test.ts",
            "src/web/src/**/*.property.test.ts",
          ],
          exclude: [...WEB_UNIT_DOM_TESTS, "node_modules/**"],
        },
        resolve: webAlias,
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          // SPA modules checked against a real engine (duckdb-wasm's node
          // bindings) colocate with the code they cover.
          include: [
            "test/integration/**/*.integration.test.ts",
            "src/web/src/**/*.integration.test.ts",
          ],
          exclude: [...PACKAGE_MANIFEST_TESTS, "node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          // Packs the CLI and checks the tarball's files and size budget. Its
          // own project so the gate can run it before the full vitest run.
          name: "package-manifest",
          environment: "node",
          include: PACKAGE_MANIFEST_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          environment: "node",
          // E2e suites boot a real `biac serve`; serial files keep those
          // process storms sequential.
          fileParallelism: false,
          include: ["test/e2e/**/*.e2e.test.ts"],
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@contract": path.resolve(__dirname, "./src/contract"),
    },
  },
});
