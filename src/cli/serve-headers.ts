import type { Connect } from "vite";

/** One response header an operator named in `BIAC_RESPONSE_HEADERS`. */
export interface ResponseHeader {
  readonly name: string;
  readonly value: string;
}

const RESPONSE_HEADERS_VARIABLE = "BIAC_RESPONSE_HEADERS";
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function responseHeaderError(
  command: string,
  lineNumber: number,
  detail: string,
): Error {
  return new Error(
    `biac ${command}: ${RESPONSE_HEADERS_VARIABLE} line ${lineNumber}: ${detail} — expected "Name: value"`,
  );
}

function splitHeaderLine(
  command: string,
  line: string,
  lineNumber: number,
): { name: string; value: string } {
  const separator = line.indexOf(":");
  if (separator === -1) {
    throw responseHeaderError(
      command,
      lineNumber,
      `no ":" in ${JSON.stringify(line)}`,
    );
  }
  const name = line.slice(0, separator).trim();
  const value = line.slice(separator + 1).trim();
  if (!HEADER_NAME.test(name)) {
    throw responseHeaderError(
      command,
      lineNumber,
      `invalid header name ${JSON.stringify(name)} in ${JSON.stringify(line)}`,
    );
  }
  return { name, value };
}

function checkedHeaderValue(
  command: string,
  name: string,
  value: string,
  line: string,
  lineNumber: number,
): string {
  if (CONTROL_CHARACTERS.test(value)) {
    throw responseHeaderError(
      command,
      lineNumber,
      `control character in the value for ${JSON.stringify(name)} in ${JSON.stringify(line)}`,
    );
  }
  if (value === "") {
    throw responseHeaderError(
      command,
      lineNumber,
      `empty value for ${JSON.stringify(name)} in ${JSON.stringify(line)}`,
    );
  }
  return value;
}

function parseResponseHeaderLine(
  command: string,
  line: string,
  lineNumber: number,
): ResponseHeader {
  const { name, value } = splitHeaderLine(command, line, lineNumber);
  return {
    name,
    value: checkedHeaderValue(command, name, value, line, lineNumber),
  };
}

/**
 * Parses the operator's `BIAC_RESPONSE_HEADERS` value: one `Name: value` per
 * line, blank lines ignored. Malformed input names the command, the variable,
 * the line, the offending text and the expected shape.
 *
 * @example
 * parseResponseHeaders("X-Report: on\n");
 * // → [{ name: "X-Report", value: "on" }]
 */
export function parseResponseHeaders(
  raw: string | undefined,
  command: "serve" | "preview" = "serve",
): readonly ResponseHeader[] {
  if (raw === undefined) return [];
  const headers: ResponseHeader[] = [];
  const seen = new Set<string>();
  for (const [index, source] of raw.split(/\r?\n/).entries()) {
    const line = source.trim();
    if (line === "") continue;
    const header = parseResponseHeaderLine(command, line, index + 1);
    const key = header.name.toLowerCase();
    if (seen.has(key)) {
      throw responseHeaderError(
        command,
        index + 1,
        `duplicate header ${JSON.stringify(header.name)} in ${JSON.stringify(line)}`,
      );
    }
    seen.add(key);
    headers.push(header);
  }
  return headers;
}

/**
 * Sent on every `biac serve` response: `nosniff` stops a browser from
 * re-typing a data file as script, `no-referrer` keeps page URLs (which carry
 * filter state) out of the Referer of outbound requests. Framing is
 * `frameAncestorsMiddleware`'s; HSTS belongs to the TLS terminator and
 * `Cross-Origin-Resource-Policy` would block the `/data/` and `/widgets/`
 * cross-origin embeds (ADR-0025, ADR-0027).
 */
export const SERVE_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** Build output under `assets/` is content-hashed, so a cached copy never goes stale. */
export const IMMUTABLE_ASSET_CACHE_CONTROL =
  "public, max-age=31536000, immutable";

function isAssetRequest(
  base: string,
  method: string | undefined,
  url: string | undefined,
): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  const pathname = (url ?? "").split("?")[0] ?? "";
  return pathname.startsWith(`${base}assets/`);
}

/**
 * Sets `SERVE_HEADERS` on every response and the immutable `Cache-Control` on
 * GET/HEAD requests under `<base>assets/`, then passes the request on.
 * Operator headers from `BIAC_RESPONSE_HEADERS` are set first so the hardened
 * headers and per-path cache policy stay authoritative. Mounted ahead of vite
 * preview's static server as a middleware rather than through
 * `preview.headers`: vite answers a matching `If-None-Match` with a bare 304
 * before applying those, and sirv's `send` keeps a header already set on the
 * response, so this `Cache-Control` wins over sirv's `no-cache`. Middlewares
 * registered from `configurePreviewServer` see `req.url` before vite strips
 * the base, so the match is on the full prefixed path.
 *
 * @example
 * server.middlewares.use(serveHeadersMiddleware("/bi-as-code/", configured));
 */
export function serveHeadersMiddleware(
  base: string,
  configuredHeaders: readonly ResponseHeader[] = [],
): Connect.NextHandleFunction {
  return (req, res, next) => {
    for (const { name, value } of configuredHeaders) {
      res.setHeader(name, value);
    }
    for (const [name, value] of Object.entries(SERVE_HEADERS)) {
      res.setHeader(name, value);
    }
    if (isAssetRequest(base, req.method, req.url)) {
      res.setHeader("Cache-Control", IMMUTABLE_ASSET_CACHE_CONTROL);
    }
    next();
  };
}
