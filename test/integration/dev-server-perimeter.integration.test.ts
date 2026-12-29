import { spawnSync } from "node:child_process";
import { request } from "node:http";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCli, startDevServer, type DevServer } from "../lib/dev-server.js";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../lib/temp-project.js";
import { readWebSocketToken, upgradeStatus } from "../lib/ws-upgrade.js";

const biac = fileURLToPath(new URL("../../bin/biac", import.meta.url));

let projectRoot = "";
let server: DevServer;
let endpoint = new URL("http://localhost/");
let token = "";

beforeAll(async () => {
  // The perimeter belongs to the spawned CLI: `bin/biac dev` composes vite
  // with `server: {}`, which is what leaves vite's own Host allowlist armed.
  buildCli();
  projectRoot = makeTempProject("biac-perimeter-");
  writeProjectFile(projectRoot, "pages/index.md", "# Home\n");
  server = await startDevServer(projectRoot);
  endpoint = new URL(server.url);
  token = readWebSocketToken(
    await (await fetch(`${server.url}@vite/client`)).text(),
  );
}, 180_000);

afterAll(() => {
  server?.kill();
  cleanupProjects();
});

/**
 * GETs the server's root with `headers` over `node:http`, which — unlike
 * `fetch` — lets a probe send the `Host` a browser would never send. The
 * address is the advertised one for the reason `upgradeStatus` states.
 */
function homeStatus(
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: endpoint.hostname,
        port: endpoint.port,
        path: "/",
        method: "GET",
        headers,
      },
      (res) => {
        let body = "";
        res.setEncoding("latin1");
        res.on("data", (chunk: string) => {
          body += chunk;
        });
        res.once("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.once("error", reject);
    req.end();
  });
}

describe("biac dev perimeter", () => {
  it("answers a loopback Host with the page", async () => {
    const response = await homeStatus({ Host: endpoint.host });

    expect(response.status).toBe(200);
  });

  it("refuses a foreign Host before any route answers", async () => {
    const response = await homeStatus({ Host: "evil.example" });

    expect(response.status).toBe(403);
    expect(response.body).toContain(
      'Blocked request. This host ("evil.example") is not allowed.',
    );
  });

  it("refuses a hostname that only ends in the attacker's own label", async () => {
    const response = await homeStatus({ Host: `localhost.evil.example` });

    expect(response.status).toBe(403);
  });

  it("keeps the HMR channel closed to a foreign Host", async () => {
    expect(await upgradeStatus(endpoint, { host: "evil.example", token })).toBe(
      "HTTP/1.1 400 Bad Request",
    );
  });

  it("refuses an HMR handshake from a foreign origin that lacks the session token", async () => {
    expect(
      await upgradeStatus(endpoint, {
        host: endpoint.host,
        origin: "http://evil.example",
      }),
    ).toBe("HTTP/1.1 400 Bad Request");
  });

  it("accepts an HMR handshake that bears the token the served client carries", async () => {
    // The token, not the origin, is the discriminator: a page on
    // evil.example cannot read it out of `/@vite/client`, which is served
    // without CORS (the next test), so the refusal above is what such a
    // page meets in practice.
    expect(
      await upgradeStatus(endpoint, {
        host: endpoint.host,
        origin: "http://evil.example",
        token,
      }),
    ).toBe("HTTP/1.1 101 Switching Protocols");
  });

  it("serves the client module that carries the token without CORS", async () => {
    const response = await fetch(`${server.url}@vite/client`, {
      headers: { Origin: "http://evil.example" },
    });
    await response.arrayBuffer();

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  // The declaration of a long timeout is the host's, not the assertion's: a
  // second gate can hold the CPU through this spawn's whole 200 ms of work.
  it("refuses --host with exit 1 naming the flag", () => {
    const run = spawnSync(
      process.execPath,
      [biac, "dev", projectRoot, "--host", "0.0.0.0"],
      { encoding: "utf8", timeout: 20_000 },
    );

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("--host");
  }, 30_000);
});
