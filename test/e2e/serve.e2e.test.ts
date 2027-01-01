import { spawnSync } from "node:child_process";
import {
  chmodSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  buildCli,
  buildProject,
  startBiacServer,
  type DevServer,
} from "../lib/dev-server.js";
import { expectParquetMagicRange } from "../lib/parquet-range.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../lib/temp-project.js";

const biac = fileURLToPath(new URL("../../bin/biac", import.meta.url));
const USER = "viewer";
const PASSWORD = "s3cret";
const CREDENTIALS: NodeJS.ProcessEnv = {
  BIAC_BASIC_USER: USER,
  BIAC_BASIC_PASSWORD: PASSWORD,
  BIAC_AUTH_DISABLED: undefined,
  BIAC_RESPONSE_HEADERS: undefined,
};
// A developer's own shell may export these; every case states its own.
const NO_AUTH_ENV: NodeJS.ProcessEnv = {
  BIAC_BASIC_USER: undefined,
  BIAC_BASIC_PASSWORD: undefined,
  BIAC_AUTH_DISABLED: undefined,
  BIAC_RESPONSE_HEADERS: undefined,
};
function basicAuthHeader(user: string, password: string): string {
  const encoded = Buffer.from(`${user}:${password}`).toString("base64");
  return `Basic ${encoded}`;
}

const AUTHORIZED = { Authorization: basicAuthHeader(USER, PASSWORD) };

let root: string;
let server: DevServer | undefined;

beforeAll(() => {
  // The e2e exercises the shipped artifact: bin/biac runs dist/cli, never src.
  buildCli();
  root = makeTempProject("biac-e2e-serve-");
  copyShippedProject(root);
  buildProject(root);
}, 240_000);

afterEach(() => {
  server?.kill();
  server = undefined;
});

afterAll(() => {
  cleanupProjects();
});

function startServe(
  environment: NodeJS.ProcessEnv,
  extraArguments: readonly string[] = [],
): Promise<DevServer> {
  return startBiacServer("serve", root, environment, extraArguments);
}

function getAuthorized(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    redirect: "manual",
    headers: { ...AUTHORIZED, ...init.headers },
  });
}

/** Path of the first built JS asset, read from the shipped project's shell. */
function builtAssetPath(): string {
  const match = readFileSync(join(root, "build", "index.html"), "utf8").match(
    /\/assets\/[^"']+\.js/,
  );
  if (!match?.[0]) {
    throw new Error("build/index.html has no /assets/*.js script");
  }
  return match[0].slice(1);
}

function runServe(
  environment: NodeJS.ProcessEnv,
  extraArguments: readonly string[],
): { status: number | null; stderr: string } {
  const run = spawnSync(
    process.execPath,
    [biac, "serve", root, "--port", "0", ...extraArguments],
    {
      encoding: "utf8",
      env: { ...process.env, ...environment },
      timeout: 20_000,
    },
  );
  return { status: run.status, stderr: run.stderr };
}

describe("biac serve credentials", () => {
  it("answers 401 with the challenge and the hardened headers without credentials", async () => {
    server = await startServe(CREDENTIALS);

    const response = await fetch(`${server.url}weekly-review/`);

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      'Basic realm="biac", charset="UTF-8"',
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  }, 60_000);

  it("answers 401 for a wrong password and 200 for the right pair", async () => {
    server = await startServe(CREDENTIALS);
    const wrong = basicAuthHeader(USER, "nope");

    const rejected = await fetch(`${server.url}weekly-review/`, {
      headers: { Authorization: wrong },
    });
    const accepted = await getAuthorized(`${server.url}weekly-review/`);

    expect(rejected.status).toBe(401);
    expect(accepted.status).toBe(200);
  }, 60_000);

  it("keeps the hardened headers on a 200 and on its 304", async () => {
    server = await startServe(CREDENTIALS);
    const url = `${server.url}weekly-review/`;

    const first = await getAuthorized(url);
    const revalidated = await getAuthorized(url, {
      headers: { "If-None-Match": first.headers.get("etag") ?? "" },
    });

    expect(revalidated.status).toBe(304);
    for (const response of [first, revalidated]) {
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("x-frame-options")).toBe("DENY");
    }
  }, 60_000);

  it("stops on SIGINT with exit code 0", async () => {
    server = await startServe(CREDENTIALS);

    expect(await server.stop()).toBe(0);
  }, 60_000);
});

describe("biac serve health check", () => {
  it("answers GET and HEAD /health without credentials while pages keep asking for them", async () => {
    server = await startServe(CREDENTIALS);

    const get = await fetch(`${server.url}health?probe=alb`);
    const head = await fetch(`${server.url}health`, { method: "HEAD" });
    const rootPage = await fetch(server.url);
    const deepPage = await fetch(`${server.url}weekly-review/`);

    expect(get.status).toBe(200);
    expect(await get.text()).toBe("ok");
    expect(get.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(get.headers.get("cache-control")).toBe("no-store");
    expect(get.headers.get("x-content-type-options")).toBe("nosniff");
    expect(get.headers.get("referrer-policy")).toBe("no-referrer");
    expect(head.status).toBe(200);
    expect(rootPage.status).toBe(401);
    expect(deepPage.status).toBe(401);
  }, 60_000);

  it("leaves other methods at /health behind auth", async () => {
    server = await startServe(CREDENTIALS);

    const response = await fetch(`${server.url}health`, { method: "POST" });

    expect(response.status).toBe(401);
  }, 60_000);

  it("answers 200 with auth disabled, without credentials, and when open on loopback", async () => {
    server = await startServe({ ...NO_AUTH_ENV, BIAC_AUTH_DISABLED: "true" });
    const disabled = await fetch(`${server.url}health`);
    server.kill();

    server = await startServe(NO_AUTH_ENV);
    const loopback = await fetch(`${server.url}health`);

    expect(disabled.status).toBe(200);
    expect(loopback.status).toBe(200);
  }, 60_000);
});

describe("biac serve operator response headers", () => {
  const CONFIGURED = {
    ...CREDENTIALS,
    BIAC_RESPONSE_HEADERS: "X-Report-Test: on",
  };

  it("sends configured headers on every response, status and path", async () => {
    server = await startServe(CONFIGURED);

    const page = await getAuthorized(`${server.url}weekly-review/`);
    const asset = await getAuthorized(`${server.url}${builtAssetPath()}`);
    const unauthorized = await fetch(`${server.url}weekly-review/`);
    const health = await fetch(`${server.url}health`);
    const miss = await getAuthorized(`${server.url}nope`);
    const redirect = await getAuthorized(
      `${server.url}weekly-review?region=West`,
    );
    const revalidated = await getAuthorized(`${server.url}weekly-review/`, {
      headers: { "If-None-Match": page.headers.get("etag") ?? "" },
    });

    expect([
      page.status,
      asset.status,
      unauthorized.status,
      health.status,
      miss.status,
      redirect.status,
      revalidated.status,
    ]).toEqual([200, 200, 401, 200, 404, 301, 304]);
    for (const response of [
      page,
      asset,
      unauthorized,
      health,
      miss,
      redirect,
      revalidated,
    ]) {
      expect(response.headers.get("x-report-test")).toBe("on");
    }
  }, 60_000);

  it("keeps both CSP policies and its own hardened headers", async () => {
    server = await startServe({
      ...CREDENTIALS,
      BIAC_RESPONSE_HEADERS: [
        "Content-Security-Policy: default-src 'self'",
        "X-Content-Type-Options: snapshot",
        "X-Frame-Options: SAMEORIGIN",
      ].join("\n"),
    });

    const response = await getAuthorized(`${server.url}weekly-review/`);
    const policy = response.headers.get("content-security-policy") ?? "";

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  }, 60_000);
});

describe("biac serve static contract", () => {
  it("caches hashed assets as immutable and nothing else", async () => {
    server = await startServe(CREDENTIALS);

    const asset = await getAuthorized(`${server.url}${builtAssetPath()}`);
    const page = await getAuthorized(`${server.url}weekly-review/`);

    expect(asset.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(asset.headers.get("content-type")).toMatch(/javascript/);
    expect(page.headers.get("cache-control")).not.toContain("immutable");
  }, 60_000);

  it("reads parquet by byte range", async () => {
    server = await startServe(CREDENTIALS);
    const parquet = join(root, "build", "data", "flights.parquet");

    const ranged = await getAuthorized(`${server.url}data/flights.parquet`, {
      headers: { Range: "bytes=0-3" },
    });

    await expectParquetMagicRange(ranged, parquet);
  }, 60_000);

  it.each([
    [".wasm", "application/wasm"],
    [".css", "text/css"],
  ])(
    "types a built %s asset as %s",
    async (extension, mediaType) => {
      server = await startServe(CREDENTIALS);
      const asset = readdirSync(join(root, "build", "assets")).find((name) =>
        name.endsWith(extension),
      );
      expect(asset).toBeDefined();

      const response = await getAuthorized(`${server.url}assets/${asset!}`);

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(
        // Test assertion interpolates one of two fixed media types.
        // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
        new RegExp(`^${mediaType}`),
      );
    },
    60_000,
  );

  it("serves a route's own index.html and redirects the slash-less form, keeping the query", async () => {
    server = await startServe(CREDENTIALS);

    const deepLink = await getAuthorized(`${server.url}weekly-review/`);
    const redirect = await getAuthorized(
      `${server.url}weekly-review?region=West`,
    );

    expect(deepLink.status).toBe(200);
    expect(deepLink.headers.get("content-type")).toMatch(/^text\/html/);
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get("location")).toBe(
      "/weekly-review/?region=West",
    );
  }, 60_000);

  it("answers an unknown route 404 with the build's 404.html, and a missing data file 404", async () => {
    server = await startServe(CREDENTIALS);
    const notFoundPage = readFileSync(join(root, "build", "404.html"), "utf8");

    const unknown = await getAuthorized(`${server.url}nope`);
    const missingData = await getAuthorized(`${server.url}data/nope.parquet`);
    const mcp = await getAuthorized(`${server.url}mcp`);

    expect(unknown.status).toBe(404);
    expect(await unknown.text()).toBe(notFoundPage);
    expect(missingData.status).toBe(404);
    expect(mcp.status).toBe(404);
  }, 60_000);
});

describe("biac serve boot guard", () => {
  it("refuses a public bind with no credentials, naming all three variables", () => {
    const run = runServe(NO_AUTH_ENV, ["--host", "0.0.0.0"]);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("BIAC_BASIC_USER");
    expect(run.stderr).toContain("BIAC_BASIC_PASSWORD");
    expect(run.stderr).toContain("BIAC_AUTH_DISABLED");
  }, 30_000);

  it("refuses a malformed BIAC_RESPONSE_HEADERS before listening", () => {
    const run = runServe(
      { ...CREDENTIALS, BIAC_RESPONSE_HEADERS: "Broken header" },
      [],
    );

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("BIAC_RESPONSE_HEADERS");
    expect(run.stderr).toContain("line 1");
    expect(run.stderr).toContain("Broken header");
    expect(run.stderr).toContain('expected "Name: value"');
  }, 30_000);

  it("still refuses when BIAC_AUTH_DISABLED is anything but 1 or true", () => {
    const run = runServe({ ...NO_AUTH_ENV, BIAC_AUTH_DISABLED: "yes" }, [
      "--host",
      "0.0.0.0",
    ]);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("BIAC_AUTH_DISABLED");
  }, 30_000);

  it("starts a public bind with auth disabled, and warns loudly", async () => {
    server = await startServe({ ...NO_AUTH_ENV, BIAC_AUTH_DISABLED: "true" }, [
      "--host",
      "0.0.0.0",
    ]);

    const open = await fetch(`${server.url}weekly-review/`);

    expect(open.status).toBe(200);
    expect(server.log().join("\n")).toContain(
      "WARNING: authentication is disabled (BIAC_AUTH_DISABLED)",
    );
  }, 60_000);

  it("warns that a half-set pair enforces nothing, and serves openly on loopback", async () => {
    server = await startServe({ ...NO_AUTH_ENV, BIAC_BASIC_USER: USER });

    const open = await fetch(`${server.url}weekly-review/`);

    expect(open.status).toBe(200);
    expect(server.log().join("\n")).toContain(
      "BIAC_BASIC_PASSWORD is missing, so basic auth is not enforced",
    );
  }, 60_000);
});

describe("biac serve on a read-only project", () => {
  // `chmod` stands in for a container's read-only root filesystem. The
  // package.json makes the project an ES module like the image's `/app`,
  // which is the case where a bundling config loader writes a temp file.
  function setProjectWritable(writable: boolean): void {
    const entries = readdirSync(root, { recursive: true, encoding: "utf8" });
    for (const path of [root, ...entries.map((entry) => join(root, entry))]) {
      const { mode } = statSync(path);
      chmodSync(path, writable ? mode | 0o200 : mode & ~0o222);
    }
  }

  it("boots and serves a page when nothing in the project can be written", async () => {
    writeFileSync(join(root, "package.json"), '{ "type": "module" }\n');
    setProjectWritable(false);
    try {
      server = await startServe(CREDENTIALS);

      const response = await getAuthorized(`${server.url}weekly-review/`);

      expect(response.status).toBe(200);
    } finally {
      setProjectWritable(true);
      rmSync(join(root, "package.json"));
    }
  }, 60_000);
});

describe("biac serve under a configured base", () => {
  let baseRoot: string;
  let baseServer: DevServer | undefined;

  beforeAll(() => {
    baseRoot = makeTempProject("biac-e2e-serve-base-");
    copyShippedProject(baseRoot);
    // base is baked at build, so the config names it before buildProject.
    const config = readFileSync(join(baseRoot, "biac.config.ts"), "utf8");
    writeProjectFile(
      baseRoot,
      "biac.config.ts",
      config.replace(/\n};\s*$/, '\n  base: "/bi-as-code/",\n};\n'),
    );
    buildProject(baseRoot);
  }, 240_000);

  afterEach(() => {
    baseServer?.kill();
    baseServer = undefined;
  });

  it("answers the health check beneath the base without credentials, not at the root", async () => {
    baseServer = await startBiacServer("serve", baseRoot, CREDENTIALS);
    const origin = baseServer.url;

    const beneathBase = await fetch(`${origin}bi-as-code/health`);
    const atRoot = await fetch(`${origin}health`);

    expect(beneathBase.status).toBe(200);
    expect(atRoot.status).toBe(401);
  }, 60_000);

  it("sends configured response headers beneath the base", async () => {
    baseServer = await startBiacServer("serve", baseRoot, {
      ...CREDENTIALS,
      BIAC_RESPONSE_HEADERS: "X-Report-Test: on",
    });

    const page = await getAuthorized(
      `${baseServer.url}bi-as-code/weekly-review/`,
    );
    const health = await fetch(`${baseServer.url}bi-as-code/health`);
    const root = await fetch(`${baseServer.url}health`);

    expect(page.headers.get("x-report-test")).toBe("on");
    expect(health.headers.get("x-report-test")).toBe("on");
    expect(root.status).toBe(401);
    expect(root.headers.get("x-report-test")).toBe("on");
  }, 60_000);

  it("redirects a slash-less route to the slash form beneath the base, keeping the query", async () => {
    baseServer = await startBiacServer("serve", baseRoot, CREDENTIALS);
    const url = `${baseServer.url}bi-as-code/`;

    const deepLink = await getAuthorized(`${url}weekly-review/`);
    const redirect = await getAuthorized(`${url}weekly-review?region=West`);

    expect(deepLink.status).toBe(200);
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get("location")).toBe(
      "/bi-as-code/weekly-review/?region=West",
    );
  }, 60_000);
});
