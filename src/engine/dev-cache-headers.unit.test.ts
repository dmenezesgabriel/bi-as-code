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

  it("marks prebundled dep files immutable", () => {
    expect(
      devAssetCacheControl("/node_modules/.vite/deps/echarts_core.js?v=abc"),
    ).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
  });

  it.each([
    "/src/main.tsx",
    "/@fs/home/site/pages/index.md",
    "/@fs/home/site/node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js",
    "/data/orders.parquet",
    undefined,
  ])("leaves live application request %s uncached", (url) => {
    expect(devAssetCacheControl(url)).toBeUndefined();
  });
});

describe("devCacheHeadersMiddleware", () => {
  it("sets Cache-Control on a GET wasm request and passes through", () => {
    // Arrange
    const headers = new Map<string, string>();
    const response = {
      setHeader: (name: string, value: string) => headers.set(name, value),
    } as unknown as ServerResponse;
    const request = {
      method: "GET",
      url: "/@fs/site/node_modules/pkg/duckdb-eh.wasm",
    } as IncomingMessage;
    let nextCalled = false;

    // Act
    devCacheHeadersMiddleware()(request, response, () => {
      nextCalled = true;
    });

    // Assert
    expect(headers.get("Cache-Control")).toBe(DEV_IMMUTABLE_CACHE_CONTROL);
    expect(nextCalled).toBe(true);
  });

  it("sets no header on a live source request", () => {
    // Arrange
    const headers = new Map<string, string>();
    const response = {
      setHeader: (name: string, value: string) => headers.set(name, value),
    } as unknown as ServerResponse;
    const request = {
      method: "GET",
      url: "/src/main.tsx",
    } as IncomingMessage;

    // Act
    devCacheHeadersMiddleware()(request, response, () => {});

    // Assert
    expect(headers.size).toBe(0);
  });
});
