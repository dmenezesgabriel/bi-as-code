import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { healthCheckMiddleware } from "./health-check.js";

/** Records what a middleware writes, as a node response would hold it. */
class RecordingResponse {
  statusCode = 200;
  readonly headers = new Map<string, string>();
  body: string | undefined;
  ended = false;

  setHeader(name: string, value: string): this {
    this.headers.set(name, value);
    return this;
  }

  end(body?: string): void {
    this.ended = true;
    this.body = body;
  }
}

function runMiddleware(
  base: string,
  method: string,
  url: string,
): { response: RecordingResponse; nextCalls: number } {
  const response = new RecordingResponse();
  let nextCalls = 0;
  healthCheckMiddleware(base)(
    { method, url } as IncomingMessage,
    response as unknown as ServerResponse,
    () => {
      nextCalls += 1;
    },
  );
  return { response, nextCalls };
}

describe("healthCheckMiddleware", () => {
  it("answers GET /health with 200, ok and no-store", () => {
    const { response, nextCalls } = runMiddleware("/", "GET", "/health");

    expect(response.statusCode).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.body).toBe("ok");
    expect(response.ended).toBe(true);
    expect(nextCalls).toBe(0);
  });

  it("answers HEAD /health with 200 and no body", () => {
    const { response, nextCalls } = runMiddleware("/", "HEAD", "/health");

    expect(response.statusCode).toBe(200);
    expect(response.body).toBeUndefined();
    expect(response.ended).toBe(true);
    expect(nextCalls).toBe(0);
  });

  it("ignores the query string on GET /health", () => {
    const { response, nextCalls } = runMiddleware(
      "/",
      "GET",
      "/health?probe=alb",
    );

    expect(response.statusCode).toBe(200);
    expect(nextCalls).toBe(0);
  });

  it("answers the base-prefixed path and leaves the root path to auth", () => {
    const prefixed = runMiddleware("/sales/", "GET", "/sales/health");
    const root = runMiddleware("/sales/", "GET", "/health");

    expect(prefixed.response.statusCode).toBe(200);
    expect(prefixed.nextCalls).toBe(0);
    expect(root.response.ended).toBe(false);
    expect(root.nextCalls).toBe(1);
  });

  it.each(["/health/", "/healthy", "/healthz", "/api/health", "/"])(
    "passes near-miss path %s on",
    (url) => {
      const { nextCalls } = runMiddleware("/", "GET", url);

      expect(nextCalls).toBe(1);
    },
  );

  it.each(["POST", "PUT", "OPTIONS"])(
    "passes %s /health on so auth and the static contract keep it",
    (method) => {
      const { response, nextCalls } = runMiddleware("/", method, "/health");

      expect(response.ended).toBe(false);
      expect(nextCalls).toBe(1);
    },
  );
});
