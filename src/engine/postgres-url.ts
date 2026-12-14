/**
 * True for an absolute `postgres:`/`postgresql:` URL with a host and a
 * database path, the connection shape `pg` accepts.
 *
 * @example
 * isPostgresUrl("postgres://postgres:biac@127.0.0.1:5432/warehouse"); // → true
 * isPostgresUrl("postgres:///warehouse"); // → false
 */
export function isPostgresUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return false;
  }
  if (parsed.hostname === "") return false;
  return parsed.pathname.replace(/^\/+/, "").length > 0;
}

/**
 * Replaces any URL user info in displayed text with `<redacted>` so an
 * error message never echoes a password.
 *
 * @example
 * redactUrlUserinfo("postgres://user:secret@db.example.com/w");
 * // → "postgres://<redacted>@db.example.com/w"
 */
export function redactUrlUserinfo(value: string): string {
  let output = "";
  let cursor = 0;
  for (;;) {
    const scheme = findUrlScheme(value, cursor);
    if (scheme === undefined) return output + value.slice(cursor);
    const authorityEnd = findAuthorityEnd(value, scheme.authorityStart);
    const at = value.lastIndexOf("@", authorityEnd - 1);
    if (at < scheme.authorityStart) {
      output += value.slice(cursor, scheme.authorityStart);
      cursor = scheme.authorityStart;
      continue;
    }
    output += value.slice(cursor, scheme.authorityStart) + "<redacted>@";
    cursor = at + 1;
  }
}

interface UrlSchemeStart {
  readonly authorityStart: number;
}

function findUrlScheme(
  value: string,
  from: number,
): UrlSchemeStart | undefined {
  let marker = value.indexOf("://", from);
  while (marker !== -1) {
    if (hasScheme(value, marker, from)) return { authorityStart: marker + 3 };
    marker = value.indexOf("://", marker + 1);
  }
  return undefined;
}

function hasScheme(value: string, marker: number, from: number): boolean {
  let start = marker;
  while (start > from && isSchemeChar(value[start - 1]!)) start--;
  if (start === marker) return false;
  return /^[a-z]$/i.test(value[start]!);
}

function isSchemeChar(char: string): boolean {
  return /^[a-z0-9+.-]$/i.test(char);
}

function findAuthorityEnd(value: string, start: number): number {
  let end = start;
  while (end < value.length && !isAuthorityEnd(value[end]!)) end++;
  return end;
}

function isAuthorityEnd(char: string): boolean {
  return char === "/" || char === "?" || char === "#" || /\s/.test(char);
}
