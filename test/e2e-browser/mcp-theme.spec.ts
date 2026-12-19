import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import type {
  AgentThemeResult,
  AgentWriteThemeResult,
} from "../../src/contract/agent.js";
import { startDevServer } from "../lib/dev-server.js";
import { callError, callJson, connectMcpClient } from "../lib/mcp-client.js";
import { paintedRgb, readRootToken } from "./contrast.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";
import { WEEKLY_REVIEW_CHART_COUNT, readyCharts } from "./echart-hosts.js";

test.use({ colorScheme: "light" });

const BRAND_PRIMARY = {
  light: "#154886",
  dark: "#60a5fa",
} as const;

async function expectSwitchPaints(page: Page, color: string): Promise<void> {
  const toggle = page.getByRole("switch", { name: "Large orders only" });
  await expect(toggle).toBeChecked();
  const expected = await paintedRgb(page, color);
  await expect
    .poll(async () =>
      paintedRgb(
        page,
        await toggle.evaluate(
          (element) => getComputedStyle(element).backgroundColor,
        ),
      ),
    )
    .toEqual(expected);
}

test("set_theme previews brand and mode live in both modes, never stores or mutates config, and reload restores disk config", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  const configFile = join(biacDev.projectDir, "biac.config.ts");
  const configBefore = readFileSync(configFile, "utf8");
  await page.goto(`${biacDev.url}weekly-review`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Weekly review" }),
  ).toBeVisible();
  const toggle = page.getByRole("switch", { name: "Large orders only" });
  await expect(toggle).toBeVisible();
  const client = await connectMcpClient(biacDev.url);

  const initial = await callJson<AgentThemeResult>(client, "get_theme");
  expect(initial).toMatchObject({
    configMode: "system",
    resolvedMode: "light",
    previewActive: false,
    configBrand: { colors: {} },
  });
  expect(initial.tokens["--primary"]).toBe("#1c1917");
  expect(await readRootToken(page, "--primary")).toBe("#1c1917");

  await toggle.click();
  await expectSwitchPaints(page, "#1c1917");

  const previewed = await callJson<AgentThemeResult>(client, "set_theme", {
    brand: {
      colors: {
        primary: BRAND_PRIMARY,
      },
    },
  });
  expect(previewed).toMatchObject({
    configMode: "system",
    resolvedMode: "light",
    previewActive: true,
    effectiveBrand: {
      colors: { primary: BRAND_PRIMARY },
    },
  });
  expect(previewed.tokens["--primary"]).toBe(BRAND_PRIMARY.light);
  expect(await readRootToken(page, "--primary")).toBe(BRAND_PRIMARY.light);
  await expectSwitchPaints(page, BRAND_PRIMARY.light);
  await expect(page.locator("style[data-biac-agent-theme]")).toHaveCount(1);
  expect(
    await page.evaluate(() => localStorage.getItem("biac.theme")),
  ).toBeNull();
  expect(readFileSync(configFile, "utf8")).toBe(configBefore);

  const dark = await callJson<AgentThemeResult>(client, "set_theme", {
    mode: "dark",
  });
  expect(dark).toMatchObject({
    configMode: "system",
    resolvedMode: "dark",
    previewActive: true,
    effectiveBrand: {
      colors: { primary: BRAND_PRIMARY },
    },
  });
  expect(dark.tokens["--primary"]).toBe(BRAND_PRIMARY.dark);
  expect(await readRootToken(page, "--primary")).toBe(BRAND_PRIMARY.dark);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(
    page.getByRole("button", { name: "Switch to light mode" }),
  ).toBeVisible();
  await expectSwitchPaints(page, BRAND_PRIMARY.dark);
  expect(
    await page.evaluate(() => localStorage.getItem("biac.theme")),
  ).toBeNull();
  expect(readFileSync(configFile, "utf8")).toBe(configBefore);

  const light = await callJson<AgentThemeResult>(client, "set_theme", {
    mode: "light",
  });
  expect(light).toMatchObject({
    resolvedMode: "light",
    previewActive: true,
    effectiveBrand: {
      colors: { primary: BRAND_PRIMARY },
    },
  });
  expect(light.tokens["--primary"]).toBe(BRAND_PRIMARY.light);
  expect(await readRootToken(page, "--primary")).toBe(BRAND_PRIMARY.light);
  await expectSwitchPaints(page, BRAND_PRIMARY.light);

  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "Weekly review" }),
  ).toBeVisible();
  expect(await readRootToken(page, "--primary")).toBe("#1c1917");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expect(page.locator("style[data-biac-agent-theme]")).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("biac.theme")),
  ).toBeNull();
  const restored = await callJson<AgentThemeResult>(client, "get_theme");
  expect(restored).toMatchObject({
    configMode: "system",
    resolvedMode: "light",
    previewActive: false,
    configBrand: { colors: {} },
  });
  expect(restored.tokens["--primary"]).toBe("#1c1917");

  const refused = await callError(client, "set_theme", {
    brand: {
      colors: {
        primary: { light: "#fdf6e3", dark: BRAND_PRIMARY.dark },
      },
    },
  });
  expect(refused).toMatch(
    /brand\.colors\.primary\.light: #fdf6e3 against --primary-foreground #ffffff measures \d+(?:\.\d+)?:1, expected at least 4\.5:1/,
  );
  expect(await readRootToken(page, "--primary")).toBe("#1c1917");
  await expect(page.locator("style[data-biac-agent-theme]")).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  expect(
    await page.evaluate(() => localStorage.getItem("biac.theme")),
  ).toBeNull();
  expect(readFileSync(configFile, "utf8")).toBe(configBefore);

  await client.close();
  expect(errors).toEqual([]);
});

test("write_theme_to_config persists the preview with comments intact, reloads the open page, and a fresh dev server serves the saved theme", async ({
  page,
  biacDevMutable,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await page.goto(biacDevMutable.url);
  await expect(
    page.getByRole("heading", { level: 1, name: "Orders overview" }),
  ).toBeVisible();
  await expect(readyCharts(page)).toHaveCount(1);
  const configFile = join(biacDevMutable.projectDir, "biac.config.ts");
  const before = readFileSync(configFile, "utf8");
  const client = await connectMcpClient(biacDevMutable.url);

  const reloaded = page.waitForEvent("load", { timeout: 20_000 });
  const saved = await callJson<AgentWriteThemeResult>(
    client,
    "write_theme_to_config",
    {
      mode: "dark",
      brand: { colors: { primary: BRAND_PRIMARY } },
    },
  );
  expect(saved).toMatchObject({
    configMode: "dark",
    configBrand: { colors: { primary: BRAND_PRIMARY } },
    reloaded: true,
  });
  await reloaded;
  await expect(
    page.getByRole("heading", { level: 1, name: "Orders overview" }),
  ).toBeVisible();

  const after = readFileSync(configFile, "utf8");
  expect(after).not.toBe(before);
  expect(after).toContain('title: "biac"');
  expect(after).toContain("// The example's own DuckDB database");
  expect(after).toContain("sources: {");
  expect(after).toContain("process.env.BIAC_WAREHOUSE_URL");
  expect(after).toContain(
    'directories: { "pages/nested": { title: "Breakdowns" } }',
  );
  expect(after).toContain('theme: "dark"');
  expect(after).toMatch(
    /brand: \{[^\n]*"light":"#154886"[^\n]*"dark":"#60a5fa"/,
  );
  expect(await readRootToken(page, "--primary")).toBe(BRAND_PRIMARY.dark);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("style[data-biac-agent-theme]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Switch to light mode" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("biac.theme")),
  ).toBeNull();
  await client.close();

  const fresh = await startDevServer(biacDevMutable.projectDir);
  try {
    await page.goto(fresh.url);
    await expect(
      page.getByRole("heading", { level: 1, name: "Orders overview" }),
    ).toBeVisible();
    await expect(readyCharts(page)).toHaveCount(1);
    expect(await readRootToken(page, "--primary")).toBe(BRAND_PRIMARY.dark);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("style[data-biac-agent-theme]")).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("biac.theme")),
    ).toBeNull();

    const freshClient = await connectMcpClient(fresh.url);
    const theme = await callJson<AgentThemeResult>(freshClient, "get_theme");
    await freshClient.close();
    expect(theme).toMatchObject({
      configMode: "dark",
      resolvedMode: "dark",
      previewActive: false,
      configBrand: { colors: { primary: BRAND_PRIMARY } },
      effectiveBrand: { colors: { primary: BRAND_PRIMARY } },
    });
    expect(theme.tokens["--primary"]).toBe(BRAND_PRIMARY.dark);
  } finally {
    await fresh.stop();
  }

  expect(errors).toEqual([]);
});
