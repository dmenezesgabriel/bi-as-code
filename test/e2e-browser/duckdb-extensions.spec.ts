import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import {
  buildProject,
  startBiacServer,
  startDevServer,
} from "../lib/dev-server.js";
import { documentedPolicyHeader } from "../lib/documented-policy.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import { serveStaticDir, type StaticDir } from "../lib/static-server.js";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
} from "./dev-server.fixture.js";
import { expectWeeklyReviewChartReady } from "./echart-hosts.js";

const REPOSITORY_DIR = join("build", "_duckdb", "fe408f28", "v1.4.3");
const EXTENSION_FILES = ["parquet", "httpfs", "json"].flatMap((name) =>
  ["eh", "mvp"].map((platform) =>
    join(REPOSITORY_DIR, `wasm_${platform}`, `${name}.duckdb_extension.wasm`),
  ),
);

/** The operator policy the Deploy on AWS guide documents, with a remote source's origin allowed. */
function documentedPolicyWithRemote(remoteOrigin: string): string {
  const line = documentedPolicyHeader();
  expect(line).not.toContain("extensions.duckdb.org");
  expect(line).toContain("connect-src 'self'");
  return line.replace(
    "connect-src 'self'",
    `connect-src 'self' ${remoteOrigin}`,
  );
}

/**
 * Blocks every request outside the site and the remote database's origin,
 * then reads the parquet page and the declared-source page. The extension
 * files must come from the site origin under `_duckdb/<revision>/`, with no
 * request to the extension host, no console error and no CSP violation.
 */
async function expectBothPagesFromOwnOrigin(
  page: Page,
  siteUrl: string,
  remoteOrigin: string,
): Promise<void> {
  const siteOrigin = new URL(siteUrl).origin;
  const allowed = new Set([siteOrigin, remoteOrigin]);
  const requests: string[] = [];
  const errors = collectConsoleErrors(page);
  page.on("request", (request) => {
    if (request.url().startsWith("http")) requests.push(request.url());
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (!url.protocol.startsWith("http") || allowed.has(url.origin)) {
      await route.continue();
      return;
    }
    await route.abort("blockedbyclient");
  });

  await page.goto(`${siteUrl}weekly-review/`);
  await expectWeeklyReviewChartReady(page);

  await page.goto(`${siteUrl}warehouse/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Warehouse");
  const table = resultTables(page);
  await expect(table).toContainText("SO-1005");
  await expect(table.locator("tbody tr")).toHaveCount(10);
  await expect(page.getByText("Page 1 of 2 · 12 rows")).toBeVisible();
  await expect(page.locator('[role="alert"]')).toHaveCount(0);

  await page.goto(`${siteUrl}extensions-probe/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Extensions probe",
  );
  const probe = resultTables(page);
  await expect(probe).toContainText("true");
  await expect(probe).toContainText("2");
  await expect(page.locator('[role="alert"]')).toHaveCount(0);

  const extensions = [
    ...new Set(
      requests.filter((url) => new URL(url).pathname.includes("/_duckdb/")),
    ),
  ];
  expect(
    extensions.map((url) => new URL(url).pathname.split("/").at(-1)).sort(),
  ).toEqual([
    "httpfs.duckdb_extension.wasm",
    "json.duckdb_extension.wasm",
    "parquet.duckdb_extension.wasm",
  ]);
  expect(
    extensions.every((url) =>
      url.startsWith(`${siteOrigin}/_duckdb/fe408f28/`),
    ),
  ).toBe(true);
  expect(
    requests.filter(
      (url) => !allowed.has(new URL(url).origin) && !url.startsWith("data:"),
    ),
  ).toEqual([]);
  expect(
    requests.some((url) => new URL(url).hostname === "extensions.duckdb.org"),
  ).toBe(false);
  expect(errors).toEqual([]);
}

test.describe("DuckDB extensions load from the site's own origin", () => {
  let dir: string;
  let projectDir: string;
  let remoteDir: string;
  let remoteDb: StaticDir;
  let remoteUrl: string;

  test.beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "biac-extensions-e2e-"));
    projectDir = join(dir, "project");
    copyShippedProject(projectDir);
    remoteDir = join(dir, "remote");
    mkdirSync(remoteDir);
    copyFileSync(
      join(projectDir, "data/warehouse.duckdb"),
      join(remoteDir, "warehouse.duckdb"),
    );
    remoteDb = await serveStaticDir(remoteDir, { allowOrigin: "*" });
    remoteUrl = `${remoteDb.url}/warehouse.duckdb`;
    writeFileSync(
      join(projectDir, "data/extensions-probe.json"),
      '[{"id":1},{"id":2}]\n',
    );
    writeFileSync(
      join(projectDir, "pages/extensions-probe.md"),
      `---
title: Extensions probe
sql:
  probe_json: data/extensions-probe.json
---

# Extensions probe

\`\`\`sql extensions_state
select
  (select count(*) from probe_json) as json_rows,
  json_valid('{"a":1}') as json_ok,
  (select bool_and(loaded) from duckdb_extensions()
    where extension_name in ('parquet', 'httpfs', 'json')) as extensions_loaded
\`\`\`

<Table data="extensions_state" title="Extensions state" />
`,
    );
    buildProject(projectDir, { BIAC_WAREHOUSE_URL: remoteUrl });
  });

  test.afterAll(async () => {
    await remoteDb.close();
    rmSync(dir, { recursive: true, force: true });
  });

  test("biac build emits both platform trees under the revision directory", () => {
    for (const file of EXTENSION_FILES) {
      expect(existsSync(join(projectDir, file)), file).toBe(true);
    }
  });

  test("biac dev serves the extensions same-origin for parquet and a remote DuckDB source", async ({
    page,
  }) => {
    const server = await startDevServer(projectDir, {
      BIAC_WAREHOUSE_URL: remoteUrl,
    });
    try {
      await expectBothPagesFromOwnOrigin(
        page,
        server.url,
        new URL(remoteUrl).origin,
      );
    } finally {
      await server.stop();
    }
  });

  test("biac preview serves them under the documented CSP with the extension host removed", async ({
    page,
  }) => {
    const server = await startBiacServer("preview", projectDir, {
      BIAC_RESPONSE_HEADERS: documentedPolicyWithRemote(
        new URL(remoteUrl).origin,
      ),
    });
    try {
      await expectBothPagesFromOwnOrigin(
        page,
        server.url,
        new URL(remoteUrl).origin,
      );
    } finally {
      await server.stop();
    }
  });

  test("biac serve serves them under the documented CSP with the extension host removed", async ({
    browser,
  }) => {
    const server = await startBiacServer("serve", projectDir, {
      BIAC_BASIC_USER: "viewer",
      BIAC_BASIC_PASSWORD: "s3cret",
      BIAC_AUTH_DISABLED: undefined,
      BIAC_RESPONSE_HEADERS: documentedPolicyWithRemote(
        new URL(remoteUrl).origin,
      ),
    });
    const context = await browser.newContext({
      httpCredentials: { username: "viewer", password: "s3cret" },
    });
    try {
      await expectBothPagesFromOwnOrigin(
        await context.newPage(),
        server.url,
        new URL(remoteUrl).origin,
      );
    } finally {
      await context.close();
      await server.stop();
    }
  });
});

/**
 * Reads the probe page from a site built without `@biac/duckdb-extensions`:
 * the extension comes from DuckDB's host, the page renders and the console
 * stays clean.
 */
async function expectProbeFromHost(page: Page, siteUrl: string): Promise<void> {
  const requests: string[] = [];
  const errors = collectConsoleErrors(page);
  page.on("request", (request) => {
    if (request.url().startsWith("http")) requests.push(request.url());
  });
  await page.goto(`${siteUrl}extensions-probe/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Extensions probe",
  );
  const probe = resultTables(page);
  await expect(probe).toContainText("true");
  await expect(probe).toContainText("2");
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  expect(
    requests.filter((url) => new URL(url).pathname.includes("/_duckdb/")),
  ).toEqual([]);
  expect(
    requests.some((url) => new URL(url).hostname === "extensions.duckdb.org"),
  ).toBe(true);
  expect(errors).toEqual([]);
}

test.describe("DuckDB extensions without the opt-in package", () => {
  let dir: string;
  let projectDir: string;

  test.beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "biac-extensions-host-"));
    projectDir = join(dir, "project");
    copyShippedProject(projectDir, { installDuckDBExtensions: false });
    writeFileSync(
      join(projectDir, "data/extensions-probe.json"),
      '[{"id":1},{"id":2}]\n',
    );
    writeFileSync(
      join(projectDir, "pages/extensions-probe.md"),
      `---
title: Extensions probe
sql:
  probe_json: data/extensions-probe.json
---

# Extensions probe

\`\`\`sql extensions_state
select
  (select count(*) from probe_json) as json_rows,
  json_valid('{"a":1}') as json_ok
\`\`\`

<Table data="extensions_state" title="Extensions state" />
`,
    );
    buildProject(projectDir);
  });

  test.afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("biac build emits no extension tree of its own", () => {
    expect(existsSync(join(projectDir, "build", "_duckdb"))).toBe(false);
  });

  test("biac dev leaves extension installs to DuckDB's host", async ({
    page,
  }) => {
    const server = await startDevServer(projectDir);
    try {
      await expectProbeFromHost(page, server.url);
    } finally {
      await server.stop();
    }
  });

  test("biac preview leaves extension installs to DuckDB's host", async ({
    page,
  }) => {
    const server = await startBiacServer("preview", projectDir);
    try {
      await expectProbeFromHost(page, server.url);
    } finally {
      await server.stop();
    }
  });
});
