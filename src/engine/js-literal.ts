/**
 * A JavaScript literal for `value`, safe to embed in generated source. The
 * values come from the project directory (page file names, titles, folder
 * names) or a page's front matter. `JSON.stringify` alone leaves U+2028 and
 * U+2029 raw, which ended a string literal before ES2019, and `<` raw, which
 * lets `</script>` close an inline script if the module is ever inlined into
 * HTML. Escaping those four characters keeps the output valid JSON with the
 * same value.
 *
 * @example
 * jsLiteral("a</script>"); // → "a\\u003c/script\\u003e", quoted
 */
export function jsLiteral(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
