import type { StorybookConfig } from "@storybook/react-vite";
import { mergeConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import remarkGfm from "remark-gfm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STORYBOOK_PREBUNDLED_DEPS } from "./prebundled-deps";
import { STORYBOOK_CACHE_DIR } from "./vite-cache";

const storybookRoot = path.dirname(fileURLToPath(import.meta.url));

// Colocated stories and MDX docs pages glob, telemetry off, viteFinal
// merge. The tailwind plugin is merged in so component stories render with
// the same styles as the app, and the pre-bundle list keeps Vite from
// re-optimizing dependencies while stories load.
const config: StorybookConfig = {
  stories: ["../src/**/*.mdx", "../src/**/*.stories.@(ts|tsx)"],
  // `docs/data` is served at `/data`, as the docs site serves it, so a docs
  // page's `![alt](/data/shot.png)` is written the same in its MDX page.
  staticDirs: ["../public", { from: "../../../docs/data", to: "/data" }],
  // The MCP server shares the dev server at /mcp on the storybook port;
  // addon-docs renders the `*.mdx` docs pages, whose canvases embed stories.
  // MDX has no GFM tables of its own, so addon-docs is handed `remark-gfm`
  // — the dialect the docs site compiles with (src/engine/compile-page.ts).
  addons: [
    {
      name: "@storybook/addon-docs",
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: { remarkPlugins: [remarkGfm] },
        },
      },
    },
    "@storybook/addon-mcp",
  ],
  // The MCP docs toolset reads the components manifest — react-vite
  // generates it (storybook.js.org/docs/ai/mcp/overview).
  features: {
    componentsManifest: true,
  },
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  core: {
    disableTelemetry: true,
  },
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      // Its own cache directory, never the app's `src/web/node_modules/.vite`
      // — see `vite-cache.ts`.
      cacheDir: STORYBOOK_CACHE_DIR,
      plugins: [tailwindcss()],
      // The wire contract both the engine and the SPA import (ADR-0042);
      // Storybook runs no app vite config, so it needs the alias itself.
      resolve: {
        alias: {
          "@contract": path.resolve(storybookRoot, "../../../src/contract"),
        },
      },
      optimizeDeps: { include: [...STORYBOOK_PREBUNDLED_DEPS] },
    }),
};

export default config;
