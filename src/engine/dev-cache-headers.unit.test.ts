import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import {
  DEV_IMMUTABLE_CACHE_CONTROL,
  devAssetCacheControl,
  devCacheHeadersMiddleware,
} from "./dev-cache-headers.js";

describe("devAssetCacheControl", () => {
  it("marks node_modules wasm under /@fs/ immutable", () => {
    expect(
      devAssetCacheControl(
        "/@fs/home/site/node_modules/@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?t=1",
      ),
    ).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
  });

  it("marks a node_modules worker script under /@fs/ immutable", () => {
    expect(
      devAssetCacheControl(
        "/@fs/home/site/node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?no-inline",
      ),
    ).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
  });

  it("marks prebundled dep files immutable", () => {
    expect(
      devAssetCacheControl("/node_modules/.vite/deps/echarts_core.js?v=abc"),
    ).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
  });

  it.each([
    "/src/main.tsx",
    "/@fs/home/site/pages/index.md",
    "/src/worker.js",
    "/data/orders.parquet",
    undefined,
  ])("leaves live application request %s uncached", (url) => {
    expect(devAssetCacheControl(url)).toBeUndefined();
  });
});

describe("devCacheHeadersMiddleware", () => {
  function dispatch(
    url: string,
    duringNext?: (response: ServerResponse) => void,
  ): { headers: Map<string, string>; nextCalled: boolean } {
    const headers = new Map<string, string>();
    const response = {
      setHeader: (name: string, value: string) => headers.set(name, value),
    } as unknown as ServerResponse;
    const request = { method: "GET", url } as IncomingMessage;
    let nextCalled = false;
    devCacheHeadersMiddleware()(request, response, () => {
      nextCalled = true;
      duringNext?.(response);
    });
    return { headers, nextCalled };
  }

  it("sets Cache-Control on a GET wasm request and passes through", () => {
    // Arrange
    const url = "/@fs/site/node_modules/pkg/duckdb-eh.wasm";

    // Act
    const { headers, nextCalled } = dispatch(url);

    // Assert
    expect(headers.get("Cache-Control")).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
    expect(nextCalled).toBe(true);
  });

  it("keeps the immutable header when Vite's transform replaces it", () => {
    // Arrange
    const url =
      "/@fs/site/node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?no-inline";

    // Act
    const { headers } = dispatch(url, (response) => {
      response.setHeader("Cache-Control", "no-cache");
    });

    // Assert
    expect(headers.get("Cache-Control")).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
  });

  it("leaves Vite's no-cache header alone on a live source request", () => {
    // Arrange
    const url = "/src/main.tsx";

    // Act
    const { headers } = dispatch(url, (response) => {
      response.setHeader("Cache-Control", "no-cache");
    });

    // Assert
    expect(headers.get("Cache-Control")).toBe("no-cache");
  });

  it("sets no header on a live source request", () => {
    // Arrange
    const url = "/src/main.tsx";

    // Act
    const { headers } = dispatch(url);

    // Assert
    expect(headers.size).toBe(0);
  });
});
