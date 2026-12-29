import { defineConfig, devices } from "@playwright/test";
import { needsStorybookServer } from "./test/lib/playwright-storybook.ts";

// Browser e2e tier: chromium project, trace on first retry, screenshot on
// failure. The global setup builds the CLI once; each test then boots its
// own `biac dev` over a temp copy of the shipped `pages/` example on an
// ephemeral port (see dev-server.fixture.ts), so tests never share state
// and hot-reload mutations stay disposable.
//
// Storybook deliberately binds 6175, not the 6006 default — other projects
// on this machine run their own instances there, and one storybook serving
// another project's stories would pass a sweep against the wrong build.
const storybookPort = Number(process.env.BIAC_STORYBOOK_PORT ?? 6175);
const startStorybook = needsStorybookServer(process.argv, process.env);
// The gate sweeps the stamped static build (`pnpm storybook:build`); the dev
// server stays for `/mcp` and local story/hot-reload work. A static run never
// reuses an existing server, so the stamp check cannot be bypassed by a dev
// server already listening on the port.
const staticStorybook = process.env.BIAC_STORYBOOK_STATIC === "1";
// Opt-in hardware Vulkan GPU offload (measured 2026-12-27 on Intel Iris Xe:
// binds Mesa Vulkan instead of SwiftShader and cuts peak RAM 2.0 -> 1.4 GiB).
const gpuLaunchArgs =
  process.env.BIAC_PLAYWRIGHT_GPU === "vulkan"
    ? [
        "--use-gl=angle",
        "--use-angle=vulkan",
        "--enable-features=Vulkan",
        "--ignore-gpu-blocklist",
      ]
    : [];

export default defineConfig({
  testDir: "./test/e2e-browser",
  outputDir: "./test/e2e-browser/test-results",
  globalSetup: "./test/e2e-browser/global-setup.ts",
  webServer: startStorybook
    ? [
        {
          // storybook-stories.spec.ts sweeps every story against one shared
          // instance — stories are read-only, so workers cannot race it. The
          // static server verifies the build stamp before serving, so a stale
          // dist/storybook fails loudly instead of sweeping old stories. A
          // developer's already-running dev Storybook is reused only for the
          // dev variant; `--ci` keeps the daemon from opening a browser.
          command: staticStorybook
            ? `node scripts/serve-storybook-static.mjs --port ${storybookPort}`
            : `pnpm storybook --ci --port ${storybookPort}`,
          url: `http://localhost:${storybookPort}`,
          reuseExistingServer: !process.env.CI && !staticStorybook,
          timeout: 120_000,
        },
      ]
    : [],
  // Each worker boots its own `biac dev` plus a Chromium (~1 GB together),
  // so playwright's half-the-cores default oversubscribes a host shared
  // with other repos' runs — measured: load average 51 on 8 cores, and
  // tests failing only under that load. `--workers=N` overrides it.
  workers: 2,
  // Budgets are twice the slowest passing step of a full run at a 50% CPU
  // quota (measured 2026-10-14: a test at 114 s, an assertion at 31.8 s),
  // so a busy host slows a run without failing it. A specific wait needs
  // no override up to this ceiling; a correct test only reports a genuine
  // failure later.
  timeout: 230_000,
  expect: { timeout: 70_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // A test that only passes on retry is a flake, not a pass: the gate's
  // browser tier retries once, and without this switch it would report the
  // retried pass as green and file the flake nowhere. This makes the retry
  // itself the failure, so SL-121's six specs are held to first attempts.
  failOnFlakyTests: true,
  // The line reporter writes a title line on every test start and overwrites
  // it with cursor escapes, which a captured (non-TTY) log keeps as one line
  // per test; dot writes one character per test instead.
  reporter: [["dot"]],
  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(gpuLaunchArgs.length > 0
          ? { launchOptions: { args: gpuLaunchArgs } }
          : {}),
      },
    },
  ],
});
