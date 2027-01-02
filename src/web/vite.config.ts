import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { chartSourceFixes } from "./vite-plugins/chart-source-fixes.ts";
import { APP_PREBUNDLED_DEPS } from "./app-prebundled-deps.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // Vite resolves a relative root against process.cwd(), not this file's
  // directory — with `pnpm dev` run from the repo root that made the whole
  // repo (untracked foreign checkouts included) the app root. Pin the root
  // to the SPA dir.
  root: __dirname,
  plugins: [chartSourceFixes(), react(), tailwindcss(), emptyProjectFallback()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // The wire shapes and helpers both src/engine and src/web read
      // (ADR-0042) — never bundled from a copy inside the SPA.
      "@contract": path.resolve(__dirname, "../../src/contract"),
    },
  },
  // The page editor and the site-search index are reached only through a
  // lazy `import()`, so their deps are named up front — the reason and the
  // regression test live in `app-prebundled-deps.ts`.
  optimizeDeps: {
    // The dev server advertises its URL only once this first batch is
    // committed (`src/engine/dev-dependency-warmup.ts`). Vite waits for a
    // browser's crawl before optimizing by default, which puts the whole
    // bundle inside the first page load; the scanner reads the same graph
    // from the entry without one.
    holdUntilCrawlEnd: false,
    // The dev pre-bundle reads echarts and zrender without going through
    // `plugins`, so the chart-library fixes are registered here as well.
    rolldownOptions: { plugins: [chartSourceFixes()] },
    include: [...APP_PREBUNDLED_DEPS],
  },
  server: {
    port: 5175,
    strictPort: true,
  },
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
  },
});

/**
 * `virtual:biac-pages`, `virtual:biac-config`, `virtual:biac-search` and
 * `virtual:biac-languages` are served by the engine's
 * `biac:pages` plugin, which `biac dev` registers inline with the project
 * dir. Bare vite invocations (`pnpm dev`, `vite build`, storybook) register
 * no pages plugin — this fallback resolves them to defaults (empty
 * manifest, stock config, no search documents, no languages) so the SPA still bundles and serves, with every
 * URL landing on the not-found page.
 */
function emptyProjectFallback(): Plugin {
  let armed = true;
  return {
    name: "biac:empty-project-fallback",
    configResolved(config) {
      armed = !config.plugins.some((plugin) => plugin.name === "biac:pages");
    },
    resolveId(id) {
      if (!armed) return;
      if (id === "virtual:biac-pages") return "\0biac:empty-pages";
      if (id === "virtual:biac-config") return "\0biac:empty-config";
      if (id === "virtual:biac-search") return "\0biac:empty-search";
      if (id === "virtual:biac-languages") return "\0biac:empty-languages";
    },
    load(id) {
      if (!armed) return;
      if (id === "\0biac:empty-pages") {
        return 'export const pages = [];\nexport const navTree = {"rootPages":[],"directories":[]};\nexport function subscribePageUpdates() {\n  return () => {};\n}\n';
      }
      if (id === "\0biac:empty-config") {
        return 'export const config = {"title":"biac","theme":"system","nav":{"sidebar":true},"sqlTables":{},"sources":{},"layout":{"page_width":"article","cards":false,"table_of_contents":true,"table_of_contents_label":"On this page"},"embed":{"origins":[]}};\n';
      }
      // One array for every call, as the languages stub keeps: an external
      // store read that returns a fresh `[]` each time re-renders forever.
      if (id === "\0biac:empty-search") {
        return "const documents = [];\nexport function searchDocumentsFor() {\n  return documents;\n}\nexport function subscribeSearchDocuments() {\n  return () => {};\n}\n";
      }
      // One array for every call: the language menu reads it as an
      // external store, which re-renders forever on a fresh `[]` each time.
      if (id === "\0biac:empty-languages") {
        return "const languages = [];\nexport function getLanguages() {\n  return languages;\n}\nexport function subscribeLanguages() {\n  return () => {};\n}\n";
      }
    },
  };
}
