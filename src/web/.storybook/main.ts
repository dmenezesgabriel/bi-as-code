import type { StorybookConfig } from "@storybook/react-vite";
import { mergeConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import remarkGfm from "remark-gfm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STORYBOOK_PREBUNDLED_DEPS } from "./prebundled-deps";
import { STORYBOOK_CACHE_DIR } from "./vite-cache";

const storybookRoot = path.dirname(fileURLToPath(import.meta.url));

function isTailwindPlugin(plugin: unknown): boolean {
  if (typeof plugin !== "object" || plugin === null || !("name" in plugin))
    return false;
  const name = (plugin as { name?: unknown }).name;
  return typeof name === "string" && name.startsWith("@tailwindcss/vite:");
}

/**
 * Storybook's Vite builder loads `src/web/vite.config.ts`, whose Tailwind
 * plugin runs Lightning CSS's optimiser in a production build; the static
 * Storybook build replaces it with a non-optimising instance so the dev
 * server's CSS token values reach the stories.
 */
function withoutTailwindPlugins(plugins: readonly unknown[]): unknown[] {
  return plugins.flatMap((plugin) => {
    if (Array.isArray(plugin)) return withoutTailwindPlugins(plugin);
    return isTailwindPlugin(plugin) ? [] : [plugin];
  });
}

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
  // generates it (storybook.js.org/docs/ai/mcp/overview). The build keeps
  // React in development mode so its console.error warnings (missing keys,
  // DOM nesting, act) still reach the sweep; production React strips them.
  features: {
    componentsManifest: true,
    developmentModeForBuild: true,
  },
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  core: {
    disableTelemetry: true,
  },
  viteFinal: (viteConfig, options) => {
    const building = options.configType === "PRODUCTION";
    const config = building
      ? {
          ...viteConfig,
          plugins: withoutTailwindPlugins(
            viteConfig.plugins ?? [],
          ) as typeof viteConfig.plugins,
        }
      : viteConfig;
    return mergeConfig(config, {
      // Its own cache directory, never the app's `src/web/node_modules/.vite`
      // — see `vite-cache.ts`.
      cacheDir: STORYBOOK_CACHE_DIR,
      // Tailwind's Lightning CSS post-pass normalises `#ffffff` to `#fff`
      // even with minification off, unlike its dev-server generation; the
      // static build swaps in a non-optimising instance so chart-token
      // stories see the dev CSS.
      plugins: [tailwindcss(building ? { optimize: false } : undefined)],
      // The wire contract both the engine and the SPA import (ADR-0042);
      // Storybook runs no app vite config, so it needs the alias itself.
      resolve: {
        alias: {
          "@contract": path.resolve(storybookRoot, "../../../src/contract"),
        },
      },
      // Only the static build needs the dev-server environment its stories
      // exercise: `?edit` and the query console fold on `import.meta.hot`,
      // which every real build strips, and `import.meta.env.DEV` switches
      // dev-only behaviour. A no-op hot channel keeps those stories
      // mountable without a Vite server. The dev server keeps its real HMR
      // for `/mcp` and story work, and production app builds are untouched.
      ...(options.configType === "PRODUCTION"
        ? {
            define: {
              "import.meta.hot":
                "({ on() {}, off() {}, send() {}, dispose() {}, accept() {}, prune() {}, invalidate() {}, data: {} })",
              "import.meta.env.DEV": "true",
              "import.meta.env.PROD": "false",
              "import.meta.env.MODE": JSON.stringify("development"),
            },
            // Chart tokens are read from the stylesheet's custom properties
            // as strings; the minifier rewrites `#ffffff` to `#fff` and
            // breaks stories that assert the token value, so the build keeps
            // the dev server's CSS.
            build: { cssMinify: false },
          }
        : {}),
      optimizeDeps: { include: [...STORYBOOK_PREBUNDLED_DEPS] },
    });
  },
};

export default config;
