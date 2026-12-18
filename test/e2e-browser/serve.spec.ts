import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildProject,
  startBiacServer,
  type DevServer,
} from "../lib/dev-server.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { expectCrossfilterRequery } from "./echart-hosts.js";

// `biac serve` over a real build/ behind HTTP basic auth. The browser sends
// credentials through the context's httpCredentials: a user:pass@ URL makes
// it refuse every fetch(), duckdb-wasm's included.

const USER = "viewer";
const PASSWORD = "s3cret";

/** The Content-Security-Policy line the Deploy on AWS guide tells operators to send. */
function documentedPolicyHeader(): string {
  const guide = readFileSync(
    new URL("../../docs/pages/ship/deploy-on-aws.md", import.meta.url),
    "utf8",
  );
  const line = /```http\n(Content-Security-Policy: [^\n]+)\n```/.exec(
    guide,
  )?.[1];
  if (!line) {
    throw new Error(
      "deploy-on-aws.md must hold a Content-Security-Policy line in an ```http fence",
    );
  }
  return line;
}

test.describe("biac serve behind basic auth", () => {
  let projectDir: string;
  let server: DevServer;

  test.beforeAll(async () => {
    projectDir = mkdtempSync(join(tmpdir(), "biac-serve-browser-"));
    copyShippedProject(projectDir);
    buildProject(projectDir);
    server = await startBiacServer("serve", projectDir, {
      BIAC_BASIC_USER: USER,
      BIAC_BASIC_PASSWORD: PASSWORD,
      BIAC_AUTH_DISABLED: undefined,
      BIAC_RESPONSE_HEADERS: documentedPolicyHeader(),
    });
  });

  test.afterAll(async () => {
    await server.stop();
    rmSync(projectDir, { recursive: true, force: true });
  });

  test("a browser with no credentials is refused before any page loads", async ({
    page,
  }) => {
    const response = await page.goto(server.url);

    expect(response?.status()).toBe(401);
    expect(response?.headers()["www-authenticate"]).toContain("Basic");
  });

  test.describe("with credentials", () => {
    test.use({ httpCredentials: { username: USER, password: PASSWORD } });

    test("a deep link renders and its data files answer under auth", async ({
      page,
    }) => {
      const errors = collectConsoleErrors(page);
      const heading = page.getByRole("heading", { level: 1 });

      await page.goto(server.url);
      await expect(heading).toHaveText("Orders overview");

      await page.goto(`${server.url}weekly-review`);
      await expect(page).toHaveURL(/\/weekly-review\/$/);
      await expect(heading).toHaveText("Weekly review");

      expect(errors).toEqual([]);
    });

    test("a Regional split bar click re-queries under auth", async ({
      page,
    }) => {
      await expectCrossfilterRequery(page, server.url);
    });

    test("renders ECharts and duckdb-wasm under the documented CSP with a clean console", async ({
      page,
    }) => {
      const errors = collectConsoleErrors(page);

      await page.goto(`${server.url}weekly-review/`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Weekly review",
      );
      await expect
        .poll(() => page.locator("canvas").count(), { timeout: 20_000 })
        .toBeGreaterThan(0);
      await expect(page.locator("table").first()).toBeVisible();
      await expect(page.locator('[role="alert"]')).toHaveCount(0);

      expect(errors).toEqual([]);
    });
  });
});
