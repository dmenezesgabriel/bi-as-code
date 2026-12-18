import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildProject,
  startBiacServer,
  type DevServer,
} from "../lib/dev-server.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import { expect, test } from "./dev-server.fixture.js";

// The expired-proxy recovery path: a client-side navigation's lazy page
// chunk fails to load (here because the built file is missing, the same
// observable failure as a sign-in HTML response), so the app reloads the
// target route once. A second failure of the same route shows the error
// face instead of reloading again.

test.describe("a route chunk that fails to load", () => {
  let projectDir: string;
  let server: DevServer;

  test.beforeAll(async () => {
    projectDir = mkdtempSync(join(tmpdir(), "biac-chunk-recovery-"));
    copyShippedProject(projectDir);
    buildProject(projectDir);
    server = await startBiacServer("preview", projectDir);
  });

  test.afterAll(async () => {
    await server.stop();
    rmSync(projectDir, { recursive: true, force: true });
  });

  test("reloads once, then shows the error face on a persistent failure", async ({
    page,
  }) => {
    // Arrange — delete the target page's built route chunk.
    const assets = join(projectDir, "build/assets");
    const chunk = readdirSync(assets).find((name) =>
      /^weekly-review-.*\.js$/.test(name),
    );
    if (!chunk) {
      throw new Error(
        `no weekly-review chunk under ${assets}; expected a file named weekly-review-*.js`,
      );
    }
    rmSync(join(assets, chunk));
    let documentLoads = 0;
    page.on("load", () => {
      documentLoads += 1;
    });

    await page.goto(server.url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Orders overview",
    );
    expect(documentLoads).toBe(1);

    // Act — client-side navigation to the route whose chunk is missing.
    const nav = page.getByRole("navigation", { name: "Site navigation" });
    await nav.getByRole("link", { name: "Weekly review" }).click();

    // Assert — one reload happens, then the persistent failure shows the
    // error face on the same route with no further reload.
    await expect(
      page.getByRole("heading", { name: "This page failed to render" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/weekly-review\/?$/);
    await expect(page.locator("main pre")).not.toBeEmpty();
    expect(documentLoads).toBe(2);
  });
});
