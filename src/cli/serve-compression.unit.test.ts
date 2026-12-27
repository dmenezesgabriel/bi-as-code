import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  negotiateEncoding,
  serveCompressionMiddleware,
} from "./serve-compression.js";

const PAYLOAD =
  "const sentence = 'the quick brown fox jumps over the lazy dog';\n".repeat(
    80,
  );

interface RawResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

let server: Server | undefined;

afterEach(async () => {
  if (server === undefined) return;
  const closing = server;
  server = undefined;
  await new Promise<void>((resolve) => closing.close(() => resolve()));
});

async function start(
  handler: (
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse,
  ) => void,
): Promise<string> {
  const middleware = serveCompressionMiddleware();
  server = createServer((req, res) => {
    middleware(req, res, () => handler(req, res));
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function get(
  url: string,
  headers: Record<string, string> = {},
  method = "GET",
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    import("node:http").then(({ request }) => {
      const req = request(url, { method, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        );
      });
      req.on("error", reject);
      req.end();
    });
  });
}

function assetHandler(
  _req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
): void {
  res.setHeader("Content-Type", "text/javascript; charset=utf-8");
  res.setHeader("Content-Length", String(Buffer.byteLength(PAYLOAD)));
  res.setHeader("ETag", 'W/"test-asset"');
  res.writeHead(200);
  res.end(PAYLOAD);
}

describe("negotiateEncoding", () => {
  it.each([
    [undefined, null],
    ["", null],
    ["identity", null],
    ["gzip", "gzip"],
    ["br", "br"],
    ["gzip, deflate, br", "br"],
    ["gzip;q=0.9, br;q=0.5", "gzip"],
    ["br;q=0, *;q=0.5", "gzip"],
    ["*;q=0", null],
  ] as const)("maps %j to %s", (header, expected) => {
    expect(negotiateEncoding(header)).toBe(expected);
  });
});

describe("serveCompressionMiddleware", () => {
  it("serves brotli when accepted and keeps Vary: Accept-Encoding", async () => {
    const url = await start((_req, res) => assetHandler(_req, res));

    const response = await get(url, { "Accept-Encoding": "gzip, br" });

    expect(response.headers["content-encoding"]).toBe("br");
    expect(response.headers.vary).toContain("Accept-Encoding");
    expect(brotliDecompressSync(response.body).toString()).toBe(PAYLOAD);
  });

  it("serves gzip when br is not accepted and decompresses to the source", async () => {
    const url = await start((_req, res) => assetHandler(_req, res));

    const response = await get(url, { "Accept-Encoding": "gzip" });

    expect(response.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(response.body).toString()).toBe(PAYLOAD);
  });

  it("caches the compressed body and keeps it chunked without a compressed Content-Length", async () => {
    const url = await start((_req, res) => assetHandler(_req, res));

    const first = await get(url, { "Accept-Encoding": "gzip" });
    const second = await get(url, { "Accept-Encoding": "gzip" });

    expect(second.headers["content-encoding"]).toBe("gzip");
    expect(second.headers["content-length"]).toBeUndefined();
    expect(second.body).toEqual(first.body);
  });

  it("keeps an existing Vary value beside Accept-Encoding", async () => {
    const url = await start((_req, res) => {
      res.setHeader("Vary", "Origin");
      assetHandler(_req, res);
    });

    const response = await get(url, { "Accept-Encoding": "gzip" });

    expect(response.headers.vary).toBe("Origin, Accept-Encoding");
  });

  it("leaves ranged and HEAD requests uncompressed", async () => {
    const url = await start((_req, res) => assetHandler(_req, res));

    const ranged = await get(url, {
      "Accept-Encoding": "gzip",
      Range: "bytes=0-9",
    });
    const head = await get(url, { "Accept-Encoding": "gzip" }, "HEAD");

    expect(ranged.headers["content-encoding"]).toBeUndefined();
    expect(head.headers["content-encoding"]).toBeUndefined();
  });

  it("leaves small and already-encoded or non-compressible bodies alone", async () => {
    const url = await start((_req, res) => {
      if (_req.url === "/small") {
        res.setHeader("Content-Type", "text/plain");
        res.end("hello");
        return;
      }
      if (_req.url === "/encoded") {
        res.setHeader("Content-Type", "text/javascript");
        res.setHeader("Content-Encoding", "gzip");
        res.end(PAYLOAD);
        return;
      }
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Content-Length", String(PAYLOAD.length));
      res.writeHead(200);
      res.end(PAYLOAD);
    });

    for (const path of ["/small", "/encoded", "/image"]) {
      const response = await get(`${url}${path}`, {
        "Accept-Encoding": "gzip",
      });
      expect(response.headers["content-encoding"]).not.toBe("br");
      if (path !== "/encoded") {
        expect(response.headers["content-encoding"]).toBeUndefined();
      }
    }
  });

  it("compresses a chunked response written with res.write", async () => {
    const url = await start((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      res.write(PAYLOAD.slice(0, PAYLOAD.length / 2));
      res.end(PAYLOAD.slice(PAYLOAD.length / 2));
    });

    const response = await get(url, { "Accept-Encoding": "gzip" });

    expect(response.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(response.body).toString()).toBe(PAYLOAD);
  });

  it("compresses an end-only response and skips when no encoding is accepted", async () => {
    const url = await start((_req, res) => {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(PAYLOAD);
    });

    const compressed = await get(url, { "Accept-Encoding": "gzip" });
    const plain = await get(url);

    expect(compressed.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(compressed.body).toString()).toBe(PAYLOAD);
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.body.toString()).toBe(PAYLOAD);
  });
});
