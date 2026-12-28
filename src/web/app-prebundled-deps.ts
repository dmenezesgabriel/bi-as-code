/**
 * Packages the SPA's dev server pre-bundles at every start (`biac dev`, and
 * Storybook through `src/web/.storybook/prebundled-deps.ts`).
 *
 * The page editor and the site-search index are reached only through a lazy
 * `import()`, which the startup crawl may never have followed when the dep
 * cache was written. Vite keys that cache on the lockfile and its config
 * alone, so a source-only change never invalidates it: their deps are then
 * discovered on first `?edit` or first search, re-optimized at runtime, and
 * the page can full-reload or fail the lazy import ("Failed to fetch
 * dynamically imported module"). Listing them here puts them in the config
 * hash, so they are pre-bundled at every start
 * (https://vite.dev/guide/dep-pre-bundling).
 *
 * `src/web/src/features/editor/lazy-editor-deps.unit.test.ts` fails when the
 * editor imports a bare specifier missing from this list;
 * `src/web/.storybook/prebundled-deps.unit.test.ts` fails when anything the
 * stories load is missing from the storybook pre-bundle built on top of it.
 */
export const APP_PREBUNDLED_DEPS: readonly string[] = [
  "react",
  "@tanstack/react-router",
  "codemirror",
  "@codemirror/state",
  "@codemirror/view",
  "@codemirror/theme-one-dark",
  "@codemirror/lang-html",
  "@codemirror/lang-markdown",
  "@codemirror/lang-sql",
  "minisearch",
];
