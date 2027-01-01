/** One translation as a page reads it: text, or a nested map of keys. */
export type TranslationValue = string | TranslationMap;

/** A language's translations, key → text or nested keys. */
export interface TranslationMap {
  [key: string]: TranslationValue;
}

/**
 * The text at a dotted `key` in `translations`, or `undefined` when the path
 * names no text — a missing part, or a map where text should be. The engine's
 * site-search prose and the browser's `{{$translations.key}}` interpolation
 * both read translations through this one rule, so a missing key is
 * `undefined` for both and each decides what absence means.
 *
 * @example
 * translationText({ report: { title: "Weekly review" } }, "report.title");
 * // → "Weekly review"
 */
export function translationText(
  translations: TranslationMap | undefined,
  key: string,
): string | undefined {
  let value: TranslationValue | undefined = translations;
  for (const part of key.split(".")) {
    // `hasOwn`: a key spelled `constructor` must not reach the prototype's
    // function and be read as text.
    if (typeof value !== "object" || !Object.hasOwn(value, part))
      return undefined;
    // Read-only Object.hasOwn lookup; no write.
    // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop
    value = value[part];
  }
  return typeof value === "string" ? value : undefined;
}
