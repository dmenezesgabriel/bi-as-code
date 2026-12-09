import type { Element, Parent, Root } from "hast";
import {
  bundledLanguages,
  createCssVariablesTheme,
  createHighlighter,
  createJavaScriptRegexEngine,
  type BundledLanguage,
} from "shiki";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

// One css-variables theme: shiki paints every token as
// `color: var(--shiki-token-*)` and the fence as `var(--shiki-background)`,
// and the SPA's styles.css defines those per mode beside the other theme
// tokens (ADR-0014). The values are chosen to read at 4.5:1 (WCAG 1.4.3) on
// the `--muted` fence surface, which github-light's comment (4.42:1) and
// keyword (4.20:1) colours did not. The same markup therefore serves light
// and dark from one compile.
const TOKEN_THEME = createCssVariablesTheme({
  name: "biac-tokens",
  variablePrefix: "--shiki-",
});

// shiki lists a grammar's embedded languages as `embeddedLangsLazy`: they
// tokenize only when already loaded, so loading a language alone leaves
// its embedded code as one plain token. mdx's JSX and `{…}` expressions
// are tsx, and the markup an `mdx echo` snippet shows is mostly JSX.
const EMBEDDED_LANGUAGES: Partial<Record<BundledLanguage, BundledLanguage[]>> =
  { mdx: ["tsx"] };

let highlighterPromise: ReturnType<typeof createHighlighter> | null = null;
const failedLanguages = new Set<string>();

/**
 * The JS engine, not oniguruma: the wasm engine loads `shiki/onig.wasm` at
 * runtime — a wasm asset a page compile should not depend on, and one the
 * build would have to emit. The JS engine transpiles the same TextMate
 * grammars to native RegExp, so one code path runs everywhere. `forgiving`
 * keeps a grammar with an unconvertible pattern on best-effort tokens
 * instead of throwing mid-page.
 */
function getHighlighter(): ReturnType<typeof createHighlighter> {
  highlighterPromise ??= createHighlighter({
    themes: [TOKEN_THEME],
    langs: ["sql"],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  return highlighterPromise;
}

/**
 * Highlights one fence into a hast tree, lazy-loading any bundled language
 * on first use. Returns null when `lang` isn't a shiki language or fails to
 * load — the fence then renders as plain code. A failed language is
 * remembered so a broken grammar costs one lookup per process, not one per
 * fence.
 *
 * @example
 * const tree = await highlightFenceToHast("sql", "select 1");
 * // tree.children[0] → <pre class="shiki biac-tokens" style="background-color:var(--shiki-background)…">
 */
export async function highlightFenceToHast(
  lang: string,
  code: string,
): Promise<Root | null> {
  if (!(lang in bundledLanguages) || failedLanguages.has(lang)) {
    return null;
  }
  try {
    const highlighter = await getHighlighter();
    const bundled = lang as BundledLanguage;
    if (!highlighter.getLoadedLanguages().includes(bundled)) {
      await highlighter.loadLanguage(
        ...(EMBEDDED_LANGUAGES[bundled] ?? []),
        bundled,
      );
    }
    return await highlighter.codeToHast(code, {
      lang: bundled,
      theme: TOKEN_THEME,
    });
  } catch {
    failedLanguages.add(lang);
    return null;
  }
}

/** One fence found in the compiled tree, with where it sits. */
interface Fence {
  pre: Element;
  code: Element;
  parent: Parent;
  index: number;
}

const LANGUAGE_CLASS = /^language-(\w+)$/;

/**
 * Rehype plugin: every fenced block whose language shiki bundles is
 * highlighted here, at compile time, and the browser receives finished
 * markup — no highlighter runtime, no grammar fetch, and no first frame of
 * plain code (ADR-0040).
 *
 * The block keeps its own `pre` and `code` elements: `code`'s class, `meta`
 * name and `echo`/`display` flags are what the SPA's `pre` overrides read
 * to run a named query, so only its children are replaced with the token
 * spans, and the `pre` takes shiki's themed class and background.
 *
 * @example
 * await compile(file, { format: "mdx", rehypePlugins: [rehypeHighlightFences] });
 */
export const rehypeHighlightFences: Plugin<[], Root> = () => async (tree) => {
  const fences: Fence[] = [];
  visit(tree, "element", (node: Element, index, parent) => {
    if (node.tagName !== "pre" || index === undefined || parent === undefined) {
      return;
    }
    const code = node.children.find(isCodeElement);
    if (code) fences.push({ pre: node, code, parent, index });
  });
  for (const fence of fences) await highlightFence(fence);
};

function isCodeElement(node: Element["children"][number]): node is Element {
  return node.type === "element" && node.tagName === "code";
}

async function highlightFence(fence: Fence): Promise<void> {
  const lang = fenceLanguage(fence.code);
  if (lang === null) return;
  const hast = await highlightFenceToHast(lang, codeText(fence.code));
  const pre = hast?.children[0];
  const code =
    pre?.type === "element" ? pre.children.find(isCodeElement) : undefined;
  if (pre?.type !== "element" || code === undefined) return;
  fence.code.children = code.children;
  fence.pre.properties.className = ["shiki", "biac-tokens"];
  if (typeof pre.properties.style === "string") {
    fence.pre.properties.style = pre.properties.style;
  }
}

/** The language named by a fence's `language-*` class, if exactly one. */
function fenceLanguage(code: Element): string | null {
  const classes = code.properties.className;
  if (!Array.isArray(classes)) return null;
  for (const name of classes) {
    if (typeof name !== "string") continue;
    const match = LANGUAGE_CLASS.exec(name);
    if (match?.[1] !== undefined) return match[1];
  }
  return null;
}

/** A fence's code as one string: its text children, line breaks kept. */
function codeText(code: Element): string {
  return code.children
    .map((child) => (child.type === "text" ? child.value : ""))
    .join("");
}
