import type { IncomingMessage, ServerResponse } from "node:http";
import type { Transform } from "node:stream";
import {
  constants as zlibConstants,
  createBrotliCompress,
  createGzip,
} from "node:zlib";
import type { Connect } from "vite";

/** Response encodings the static host can produce. */
export type CompressionEncoding = "br" | "gzip";

type HeaderValue = string | readonly string[] | number | undefined;
type WriteCallback = (error?: Error | null) => void;
type OriginalWrite = (
  chunk: unknown,
  encoding?: BufferEncoding,
  callback?: WriteCallback,
) => boolean;
type OriginalEnd = (
  chunk?: unknown,
  encoding?: BufferEncoding | (() => void),
  callback?: () => void,
) => ServerResponse;
type OriginalWriteHead = (
  statusCode: number,
  statusMessageOrHeaders?: string | Record<string, HeaderValue>,
  headers?: Record<string, HeaderValue>,
) => ServerResponse;

const MIN_COMPRESS_BYTES = 1024;
const MAX_CACHED_BODIES = 128;
const BROTLI_QUALITY = 5;
const GZIP_LEVEL = 6;
const COMPRESSIBLE_MEDIA_TYPES: ReadonlySet<string> = new Set([
  "text/html",
  "text/css",
  "text/javascript",
  "text/csv",
  "text/xml",
  "text/plain",
  "application/javascript",
  "application/json",
  "application/geo+json",
  "application/wasm",
  "image/svg+xml",
]);

/**
 * The response encoding to use, preferring brotli over gzip when both are
 * acceptable. `null` means the client accepts neither.
 *
 * @example
 * negotiateEncoding("gzip, br"); // → "br"
 */
export function negotiateEncoding(
  acceptEncoding: HeaderValue,
): CompressionEncoding | null {
  if (acceptEncoding === undefined) return null;
  const header = Array.isArray(acceptEncoding)
    ? acceptEncoding.join(",")
    : String(acceptEncoding);
  const weights = new Map<string, number>();
  for (const part of header.split(",")) {
    const [name, ...params] = part.trim().split(";");
    const token = name?.trim().toLowerCase();
    if (token) weights.set(token, qualityOf(params));
  }
  const wildcard = weights.get("*");
  const br = weights.get("br") ?? wildcard ?? 0;
  const gzip = weights.get("gzip") ?? weights.get("x-gzip") ?? wildcard ?? 0;
  if (br <= 0 && gzip <= 0) return null;
  return br >= gzip ? "br" : "gzip";
}

function qualityOf(params: readonly string[]): number {
  for (const param of params) {
    const match = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(param);
    if (match === null) continue;
    const weight = Number(match[1]);
    return Number.isFinite(weight) ? weight : 0;
  }
  return 1;
}

function headerNamed(
  headers: Record<string, HeaderValue>,
  name: string,
): HeaderValue {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) return headers[key];
  }
  return undefined;
}

const DROPPED_HEADERS: ReadonlySet<string> = new Set([
  "content-length",
  "vary",
  "content-encoding",
]);

function deleteHeadersNamed(
  headers: Record<string, HeaderValue>,
  names: ReadonlySet<string>,
): void {
  for (const key of Object.keys(headers)) {
    if (names.has(key.toLowerCase())) delete headers[key];
  }
}

function mediaTypeOf(headers: Record<string, HeaderValue>): string {
  const value = headerNamed(headers, "content-type");
  const text = Array.isArray(value) ? (value[0] ?? "") : String(value ?? "");
  return text.split(";")[0]?.trim().toLowerCase() ?? "";
}

function mergeVary(existing: HeaderValue, addition: string): string {
  const text = Array.isArray(existing)
    ? existing.join(", ")
    : String(existing ?? "");
  const tokens = text
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "");
  if (!tokens.some((token) => token.toLowerCase() === addition.toLowerCase())) {
    tokens.push(addition);
  }
  return tokens.join(", ");
}

interface CompressionState {
  readonly encoding: CompressionEncoding;
  readonly cache: Map<string, Buffer>;
  cached: Buffer | undefined;
  stream: Transform | undefined;
  chunks: Buffer[];
  decided: boolean;
}

/**
 * Compresses GET responses for text, script and wasm bodies of at least 1 KiB
 * with brotli or gzip as `Accept-Encoding` allows. HEAD and ranged requests
 * pass through; existing `Vary` values are kept and `Accept-Encoding` joined;
 * compressed bodies are cached per server instance so the large wasm and
 * script files compress once.
 *
 * @example
 * server.middlewares.use(serveCompressionMiddleware());
 */
export function serveCompressionMiddleware(): Connect.NextHandleFunction {
  const cache = new Map<string, Buffer>();
  return (req, res, next) => {
    if (req.method !== "GET" || req.headers.range !== undefined) return next();
    const acceptEncoding = req.headers["accept-encoding"];
    const encoding = negotiateEncoding(acceptEncoding);
    if (encoding === null) return next();
    wrapResponse(req, res, encoding, cache);
    // Vite preview mounts its own gzip-only compression middleware after the
    // plugin middlewares; it reads this header synchronously and would
    // otherwise compress first, so hide the header for its pass.
    req.headers["accept-encoding"] = "";
    try {
      next();
    } finally {
      if (acceptEncoding === undefined) delete req.headers["accept-encoding"];
      else req.headers["accept-encoding"] = acceptEncoding;
    }
  };
}

function wrapResponse(
  req: IncomingMessage,
  res: ServerResponse,
  encoding: CompressionEncoding,
  cache: Map<string, Buffer>,
): void {
  const state: CompressionState = {
    encoding,
    cache,
    cached: undefined,
    stream: undefined,
    chunks: [],
    decided: false,
  };
  const originalWriteHead = res.writeHead.bind(
    res,
  ) as unknown as OriginalWriteHead;
  const originalWrite = res.write.bind(res) as unknown as OriginalWrite;
  const originalEnd = res.end.bind(res) as unknown as OriginalEnd;

  const begin = (
    statusCode: number,
    headers: Record<string, HeaderValue>,
    bodyLength: number | undefined,
  ): boolean => {
    if (state.decided) {
      return state.stream !== undefined || state.cached !== undefined;
    }
    state.decided = true;
    if (statusCode !== 200 && statusCode !== 404) return false;
    if (!COMPRESSIBLE_MEDIA_TYPES.has(mediaTypeOf(headers))) return false;
    if (headerNamed(headers, "content-encoding") !== undefined) return false;
    const length =
      bodyLength ?? numericLength(headerNamed(headers, "content-length"));
    if (length !== undefined && length < MIN_COMPRESS_BYTES) return false;
    startEncoding(req, res, state, headers, length, originalWrite, originalEnd);
    return state.stream !== undefined || state.cached !== undefined;
  };

  res.writeHead = function writeHead(
    this: ServerResponse,
    statusCode: number,
    ...args: unknown[]
  ): ServerResponse {
    const statusMessage = typeof args[0] === "string" ? args[0] : undefined;
    const raw = (typeof args[0] === "string" ? args[1] : args[0]) as
      Record<string, HeaderValue> | undefined;
    if (raw !== undefined && Array.isArray(raw)) {
      return originalWriteHead(statusCode, raw as never);
    }
    const headers: Record<string, HeaderValue> = { ...(raw ?? {}) };
    const merged = { ...headersFromResponse(res), ...headers };
    const compressed = begin(Number(statusCode), merged, undefined);
    if (!compressed) {
      return statusMessage === undefined
        ? originalWriteHead(statusCode, headers)
        : originalWriteHead(statusCode, statusMessage, headers);
    }
    deleteHeadersNamed(headers, DROPPED_HEADERS);
    if (statusMessage === undefined) {
      return originalWriteHead(statusCode, headers);
    }
    return originalWriteHead(statusCode, statusMessage, headers);
  } as ServerResponse["writeHead"];

  res.write = function write(
    this: ServerResponse,
    chunk: unknown,
    encodingOrCallback?: BufferEncoding | ((error?: Error | null) => void),
    callback?: (error?: Error | null) => void,
  ): boolean {
    if (state.cached !== undefined) {
      invokeWriteCallback(encodingOrCallback, callback);
      return true;
    }
    if (state.stream === undefined && !state.decided && !res.headersSent) {
      begin(res.statusCode, headersFromResponse(res), undefined);
      if (state.cached !== undefined) {
        invokeWriteCallback(encodingOrCallback, callback);
        return true;
      }
    }
    if (state.stream === undefined) {
      return originalWrite(
        chunk,
        encodingOrCallback as BufferEncoding | undefined,
        callback,
      );
    }
    if (
      typeof encodingOrCallback === "function" ||
      encodingOrCallback === undefined
    ) {
      return state.stream.write(chunk, callback);
    }
    return state.stream.write(chunk, encodingOrCallback, callback);
  } as ServerResponse["write"];

  const beginEnd = (chunk: unknown): void => {
    if (state.decided || res.headersSent) return;
    const length =
      chunk === undefined || chunk === null ? 0 : byteLength(chunk);
    begin(res.statusCode, headersFromResponse(res), length);
  };

  const endStream = (
    stream: Transform,
    chunk: unknown,
    encoding: BufferEncoding | (() => void) | undefined,
  ): void => {
    if (typeof encoding === "function" || encoding === undefined) {
      stream.end(chunk);
      return;
    }
    stream.end(chunk, encoding);
  };

  res.end = function end(
    this: ServerResponse,
    chunk?: unknown,
    encodingOrCallback?: BufferEncoding | (() => void),
    callback?: () => void,
  ): ServerResponse {
    const done =
      typeof encodingOrCallback === "function" ? encodingOrCallback : callback;
    if (state.cached !== undefined) {
      return originalEnd(state.cached, done);
    }
    if (state.stream === undefined) beginEnd(chunk);
    if (state.cached !== undefined) {
      return originalEnd(state.cached, done);
    }
    if (state.stream === undefined) {
      return originalEnd(chunk, encodingOrCallback, callback);
    }
    endStream(state.stream, chunk, encodingOrCallback);
    if (done !== undefined) res.once("finish", done);
    return res;
  } as ServerResponse["end"];
}

function startEncoding(
  req: IncomingMessage,
  res: ServerResponse,
  state: CompressionState,
  headers: Record<string, HeaderValue>,
  contentLength: number | undefined,
  originalWrite: OriginalWrite,
  originalEnd: OriginalEnd,
): void {
  const etag = headerNamed(headers, "etag") ?? res.getHeader("etag");
  const modified = headerNamed(headers, "last-modified");
  const cacheKey = `${state.encoding}\u0000${req.url ?? ""}\u0000${String(etag ?? modified ?? contentLength ?? "")}`;
  const existingVary = headerNamed(headers, "vary") ?? res.getHeader("vary");
  res.setHeader("Vary", mergeVary(existingVary, "Accept-Encoding"));
  res.setHeader("Content-Encoding", state.encoding);
  res.removeHeader("Content-Length");
  const cached = state.cache.get(cacheKey);
  if (cached !== undefined) {
    state.cached = cached;
    return;
  }
  const stream = createCompressor(state.encoding);
  state.stream = stream;
  stream.on("data", (chunk: Buffer) => {
    state.chunks.push(chunk);
    if (res.destroyed) return;
    if (!originalWrite(chunk)) stream.pause();
  });
  stream.on("drain", () => res.emit("drain"));
  res.on("drain", () => stream.resume());
  stream.on("end", () => {
    remember(state.cache, cacheKey, Buffer.concat(state.chunks));
    if (!res.writableEnded) originalEnd();
  });
  stream.on("error", () => {
    if (!res.writableEnded) originalEnd();
  });
}

function createCompressor(encoding: CompressionEncoding): Transform {
  if (encoding === "br") {
    return createBrotliCompress({
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY },
    });
  }
  return createGzip({ level: GZIP_LEVEL });
}

function headersFromResponse(res: ServerResponse): Record<string, HeaderValue> {
  const headers: Record<string, HeaderValue> = {};
  for (const [key, value] of Object.entries(res.getHeaders())) {
    if (value !== undefined) headers[key] = value as HeaderValue;
  }
  return headers;
}

function numericLength(value: HeaderValue): number | undefined {
  if (value === undefined) return undefined;
  const length = Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(length) ? length : undefined;
}

function byteLength(chunk: unknown): number {
  if (typeof chunk === "string") return Buffer.byteLength(chunk);
  if (chunk instanceof Uint8Array) return chunk.byteLength;
  return 0;
}

function invokeWriteCallback(
  encodingOrCallback:
    BufferEncoding | ((error?: Error | null) => void) | undefined,
  callback: ((error?: Error | null) => void) | undefined,
): void {
  if (typeof encodingOrCallback === "function") encodingOrCallback(null);
  else callback?.(null);
}

function remember(cache: Map<string, Buffer>, key: string, body: Buffer): void {
  if (cache.size >= MAX_CACHED_BODIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, body);
}
