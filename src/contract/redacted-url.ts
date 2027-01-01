/**
 * `url` as an error message, MCP result or log may carry it: user info is
 * dropped and any query string is replaced, so a signed URL's credential is
 * never echoed. A project-relative path such as `data/w.duckdb` is not a URL
 * and passes through unchanged.
 *
 * @example
 * redactedUrl("https://h/w.duckdb?X-Amz-Signature=abc");
 * // → "https://h/w.duckdb?<redacted>"
 */
export function redactedUrl(url: string): string {
  const parsed = parseUrl(url);
  if (parsed === null) return url;
  const { origin, pathname, search } = parsed;
  return search === ""
    ? `${origin}${pathname}`
    : // URL marker and log text, not HTML.
      // nosemgrep: javascript.lang.security.html-in-template-string
      `${origin}${pathname}?<redacted>`;
}

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}
