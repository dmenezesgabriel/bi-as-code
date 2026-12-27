#!/usr/bin/env node
// Serves the stamped static Storybook bundle the gate sweeps. Refuses to start
// when the bundle is missing or its stamp does not match the current inputs.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertStorybookBundleFresh,
  STORYBOOK_BUNDLE_PATH,
} from "../src/web/.storybook/storybook-static.ts";

const DEFAULT_PORT = 6175;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mdx": "text/markdown; charset=utf-8",
};

function parsePort(argv) {
  const index = argv.indexOf("--port");
  if (index < 0) return DEFAULT_PORT;
  const raw = argv[index + 1];
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(
      `invalid --port value ${JSON.stringify(raw)}; expected an integer 1-65535`,
    );
  }
  return port;
}

function contentType(pathname) {
  return TYPES[extname(pathname)] ?? "application/octet-stream";
}

function cacheControl(pathname) {
  return pathname.startsWith("/assets/")
    ? "public, max-age=31536000, immutable"
    : "no-cache";
}

function resolveRequestPath(bundleDir, requestUrl) {
  const url = new URL(requestUrl ?? "/", "http://localhost");
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return { error: 400 };
  }
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = resolve(bundleDir, `.${pathname}`);
  if (file !== bundleDir && !file.startsWith(`${bundleDir}${sep}`)) {
    return { error: 403 };
  }
  if (!existsSync(file) || !statSync(file).isFile()) return { error: 404 };
  return { pathname, file };
}

function handleRequest(bundleDir, request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" });
    response.end();
    return;
  }
  const resolved = resolveRequestPath(bundleDir, request.url);
  if (resolved.error) {
    response.writeHead(resolved.error, { "content-type": "text/plain" });
    response.end(resolved.error === 404 ? "not found" : "invalid path");
    return;
  }
  const stat = statSync(resolved.file);
  response.writeHead(200, {
    "content-type": contentType(resolved.pathname),
    "content-length": stat.size,
    "cache-control": cacheControl(resolved.pathname),
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(resolved.file).pipe(response);
}

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const bundleDir = resolve(repoRoot, STORYBOOK_BUNDLE_PATH);
try {
  assertStorybookBundleFresh(bundleDir, repoRoot);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
const port = parsePort(process.argv.slice(2));
createServer((request, response) => handleRequest(bundleDir, request, response))
  .on("error", (error) => {
    console.error(
      `static Storybook server on port ${port} failed: ${error.message}`,
    );
    process.exit(1);
  })
  .listen(port, () => {
    console.log(`static Storybook ${bundleDir} on http://localhost:${port}`);
  });
