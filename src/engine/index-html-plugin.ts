import type { HtmlTagDescriptor, Plugin } from "vite";
import { brandCss } from "./brand-css.js";
import type { ProjectContext } from "./project-context.js";

/**
 * Puts the project's theme default and brand stylesheet into index.html. The
 * inline theme script in index.html runs before any module loads, so
 * `virtual:biac-config`'s default reaches it as a plain global; the brand
 * stylesheet is inline and ahead of the app root so it applies before first
 * paint.
 *
 * @example
 * // in pagesPlugin: indexHtmlPlugin(context)
 */
export function indexHtmlPlugin(context: ProjectContext): Plugin {
  return {
    name: "biac:pages:index-html",
    // head-prepend guarantees the value exists before that script runs;
    // without it a `theme: "dark"` project would paint one light frame on
    // every load.
    async transformIndexHtml() {
      const { theme, brand } = await context.getConfig();
      return [
        {
          tag: "script",
          children: `globalThis.__BIAC_THEME__=${JSON.stringify(theme)};`,
          injectTo: "head-prepend" as const,
        },
        ...brandStyleTags(brandCss(brand)),
      ];
    },
  };
}

/**
 * The brand stylesheet as index.html's first `<body>` element, none when
 * empty. It must follow every theme stylesheet to win at their equal
 * specificity: in dev vite appends `styles.css` to `<head>` as a `<style>`
 * when `main.tsx` runs, after anything injected into `<head>`. Inline and
 * ahead of the app root, it still applies before first paint.
 */
function brandStyleTags(css: string): HtmlTagDescriptor[] {
  if (css === "") return [];
  return [{ tag: "style", children: css, injectTo: "body-prepend" }];
}
