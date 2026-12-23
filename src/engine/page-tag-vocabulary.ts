import { PAGE_WIDGET_TAGS } from "../contract/page-tags.js";
import { didYouMean } from "./closest-key.js";

/** The tag name a page writes for `<Partial file="…" />`. */
export const PARTIAL_TAG = "Partial";

// A page tag is resolved by name alone, so one case test is what tells a tag
// from an HTML element the browser draws itself: PascalCase is a tag, and a
// component file's stem must have the same shape.
const PAGE_TAG_NAME = /^[A-Z][A-Za-z0-9]*$/;

/**
 * Whether a JSX name is a page tag rather than an HTML element. It is the same
 * shape a component file's stem must have, so a name discovery accepts is a
 * name a page can write and the reverse.
 *
 * @example
 * isPageTagName("KpiCard"); // true
 * isPageTagName("Kpi-Card"); // false — an element, not a tag
 */
export function isPageTagName(name: string): boolean {
  return PAGE_TAG_NAME.test(name);
}

/**
 * Every tag a page may write: each built-in widget, `Partial`, then the
 * project's own components. A rendered element override is not among them —
 * a page never writes one as a tag, so suggesting one teaches nothing.
 *
 * @example
 * pageTagVocabulary(["KpiCard"]).slice(-2); // ["Partial", "KpiCard"]
 */
export function pageTagVocabulary(
  components: readonly string[],
): readonly string[] {
  return [...PAGE_WIDGET_TAGS, PARTIAL_TAG, ...components];
}

/**
 * What fails the page at a JSX name no tag list holds, or undefined when a
 * page may write that name: a built-in tag, a component, `Partial`, or a name
 * that is not a page tag at all — an HTML element, a member expression.
 *
 * @example
 * pageTagFault("KpiKard", pageTagVocabulary(["KpiCard"]));
 * // "<KpiKard>: unknown page tag, expected a built-in tag or a component file in components/ (did you mean KpiCard?)"
 */
export function pageTagFault(
  name: string,
  vocabulary: readonly string[],
): string | undefined {
  if (!isPageTagName(name)) return undefined;
  if (vocabulary.includes(name)) return undefined;
  return `<${name}>: unknown page tag, expected a built-in tag or a component file in components/${didYouMean(name, vocabulary)}`;
}
