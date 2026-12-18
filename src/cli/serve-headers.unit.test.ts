import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import {
  IMMUTABLE_ASSET_CACHE_CONTROL,
  SERVE_HEADERS,
  parseResponseHeaders,
  serveHeadersMiddleware,
} from "./serve-headers.js";

/** Records the headers a middleware sets, as a node response would hold them. */
class RecordingResponse {
  readonly headers = new Map<string, string>();

  setHeader(name: string, value: string): this {
    this.headers.set(name, value);
    return this;
  }
}

function runMiddleware(
  base: string,
  url: string,
  method = "GET",
  extraHeaders = parseResponseHeaders(undefined),
): { headers: Map<string, string>; nextCalls: unknown[][] } {
  const response = new RecordingResponse();
  const nextCalls: unknown[][] = [];
  serveHeadersMiddleware(base, extraHeaders)(
    { url, method } as IncomingMessage,
    response as unknown as ServerResponse,
    (...args: unknown[]) => {
      nextCalls.push(args);
    },
  );
  return { headers: response.headers, nextCalls };
}

describe("parseResponseHeaders", () => {
  it("treats an unset or blank variable as no headers", () => {
    expect(parseResponseHeaders(undefined)).toEqual([]);
    expect(parseResponseHeaders("")).toEqual([]);
    expect(parseResponseHeaders("\n  \n\t\n")).toEqual([]);
  });

  it("parses one Name: value line, keeping colons and semicolons in the value", () => {
    expect(
      parseResponseHeaders(
        "Content-Security-Policy: default-src 'self'; connect-src 'self'",
      ),
    ).toEqual([
      {
        name: "Content-Security-Policy",
        value: "default-src 'self'; connect-src 'self'",
      },
    ]);
  });

  it("parses multiple lines, ignoring blank lines and surrounding whitespace", () => {
    expect(
      parseResponseHeaders(
        " X-Report-Test : on \n\nStrict-Transport-Security: max-age=31536000\r\n",
      ),
    ).toEqual([
      { name: "X-Report-Test", value: "on" },
      {
        name: "Strict-Transport-Security",
        value: "max-age=31536000",
      },
    ]);
  });

  it.each([
    [
      "not-a-header",
      /BIAC_RESPONSE_HEADERS line 1.*not-a-header.*Name: value/s,
    ],
    [
      "\nBad Name: value",
      /BIAC_RESPONSE_HEADERS line 2.*Bad Name.*Name: value/s,
    ],
    ["X-Empty:   ", /BIAC_RESPONSE_HEADERS line 1.*X-Empty.*Name: value/s],
    [
      "X-First: one\nx-first: two",
      /BIAC_RESPONSE_HEADERS line 2.*x-first.*Name: value/s,
    ],
    [
      "X-Control: one\u0001two",
      /BIAC_RESPONSE_HEADERS line 1.*X-Control.*Name: value/s,
    ],
  ])("refuses malformed input %j with the line and shape", (raw, expected) => {
    expect(() => parseResponseHeaders(raw)).toThrow(expected);
  });
});

describe("serveHeadersMiddleware with configured headers", () => {
  it("sets configured headers on every response alongside the hardened headers", () => {
    const configured = parseResponseHeaders(
      "Content-Security-Policy: default-src 'self'\nX-Custom: one: two",
    );

    const { headers } = runMiddleware(
      "/",
      "/weekly-review/",
      "GET",
      configured,
    );

    expect(headers.get("Content-Security-Policy")).toBe("default-src 'self'");
    expect(headers.get("X-Custom")).toBe("one: two");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("keeps its own hardened headers when a configured line names one", () => {
    const configured = parseResponseHeaders(
      "X-Content-Type-Options: snapshot\nReferrer-Policy: unsafe-url",
    );

    const { headers } = runMiddleware("/", "/", "GET", configured);

    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
  });
});

describe("SERVE_HEADERS", () => {
  it("forbids content sniffing and referrer leaks", () => {
    expect(SERVE_HEADERS).toEqual({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
  });
});

describe("serveHeadersMiddleware", () => {
  it.each(["/", "/orders/", "/data/orders.parquet"])(
    "sets the hardened headers on %s",
    (url) => {
      const { headers } = runMiddleware("/", url);

      expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    },
  );

  it("sets the hardened headers on methods other than GET and HEAD", () => {
    const { headers } = runMiddleware("/", "/orders/", "POST");

    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it.each([
    ["/", "/assets/app-abc.js"],
    ["/", "/assets/app-abc.js?v=1"],
    ["/bi-as-code/", "/bi-as-code/assets/app-abc.js"],
  ])("caches assets immutably at base %s for %s", (base, url) => {
    const { headers } = runMiddleware(base, url);

    expect(headers.get("Cache-Control")).toBe(IMMUTABLE_ASSET_CACHE_CONTROL);
  });

  it("caches assets immutably on HEAD", () => {
    const { headers } = runMiddleware("/", "/assets/app-abc.js", "HEAD");

    expect(headers.get("Cache-Control")).toBe(IMMUTABLE_ASSET_CACHE_CONTROL);
  });

  it.each([
    ["/", "/data/orders.parquet", "GET"],
    ["/", "/index.html", "GET"],
    ["/", "/assets", "GET"],
    ["/", "/other/assets/app-abc.js", "GET"],
    ["/bi-as-code/", "/assets/app-abc.js", "GET"],
    ["/", "/assets/app-abc.js", "POST"],
  ])("leaves caching alone at base %s for %s %s", (base, url, method) => {
    const { headers } = runMiddleware(base, url, method);

    expect(headers.has("Cache-Control")).toBe(false);
  });

  it("passes the request on exactly once", () => {
    const { nextCalls } = runMiddleware("/", "/assets/app-abc.js");

    expect(nextCalls).toEqual([[]]);
  });
});
