import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DUCKDB_EXTENSION_FILES,
  duckdbExtensionRepositoryPath,
} from "../contract/duckdb-extensions.js";
import { duckdbExtensionSourceDir } from "./duckdb-extensions.js";
import { duckdbExtensionMiddleware } from "./serve-duckdb-extensions.js";

interface Probe {
  url: string;
  close(): Promise<void>;
}

const openProbes: Probe[] = [];

async function probeServer(): Promise<Probe> {
  const prefix = `/${duckdbExtensionRepositoryPath()}`;
  const middleware = duckdbExtensionMiddleware();
  const server = createServer((req, res) => {
    if (!req.url?.startsWith(prefix)) {
      res.statusCode = 404;
      res.end("outside prefix");
      return;
    }
    req.url = req.url.slice(prefix.length) || "/";
    middleware(req, res, () => {
      res.statusCode = 404;
      res.end("next");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const probe: Probe = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${prefix}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
  openProbes.push(probe);
  return probe;
}

afterEach(async () => {
  for (const probe of openProbes.splice(0)) await probe.close();
});

/** Sends a path verbatim — `fetch` normalizes `/../` before it leaves. */
function rawStatus(base: string, path: string): Promise<number> {
  const url = new URL(base);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${path}`,
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("duckdbExtensionMiddleware", () => {
  it("serves every pinned extension byte-for-byte as wasm", async () => {
    const probe = await probeServer();

    for (const file of DUCKDB_EXTENSION_FILES) {
      const response = await fetch(`${probe.url}/${file.path}`);
      const body = Buffer.from(await response.arrayBuffer());

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/wasm");
      expect(response.headers.get("content-length")).toBe(String(file.bytes));
      expect(
        body.equals(readFileSync(join(duckdbExtensionSourceDir(), file.path))),
      ).toBe(true);
    }
  });

  it("answers HEAD with the size and no body", async () => {
    const probe = await probeServer();
    const file = DUCKDB_EXTENSION_FILES[0]!;

    const response = await fetch(`${probe.url}/${file.path}`, {
      method: "HEAD",
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-length")).toBe(String(file.bytes));
    expect(await response.text()).toBe("");
  });

  it("answers a missing extension with 404 instead of falling through", async () => {
    const probe = await probeServer();

    const response = await fetch(
      `${probe.url}/v1.4.3/wasm_eh/nope.duckdb_extension.wasm`,
    );

    expect(response.status).toBe(404);
    expect(await response.text()).not.toBe("next");
  });

  it.each([
    ["a path escaping the repository", "/../package.json", 403],
    ["a malformed escape", "/%zz", 400],
  ])("refuses %s", async (_case, path, status) => {
    const probe = await probeServer();

    expect(await rawStatus(probe.url, path)).toBe(status);
  });

  it("refuses a non-GET/HEAD method", async () => {
    const probe = await probeServer();

    const response = await fetch(
      `${probe.url}/${DUCKDB_EXTENSION_FILES[0]!.path}`,
      {
        method: "POST",
      },
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });
});
