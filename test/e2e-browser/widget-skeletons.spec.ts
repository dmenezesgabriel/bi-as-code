import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { startDevServer, type DevServer } from "../lib/dev-server.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import {
  installCrossfilterProbe,
  waitForWorkerRequest,
} from "./crossfilter-probe.js";
import { collectConsoleErrors, expect, test } from "./dev-server.fixture.js";

// A fence slow enough that duckdb-wasm answers several POLL_PENDING_QUERY
// requests before its first chunk, so all three loading faces are observable
// without a network stub. One fence feeds the KPI, the chart and the table.
const SLOW_PAGE = `---
title: Slow aggregates
---

# Slow aggregates

\`\`\`sql slow
select i % 10 as k, count(*) as n from range(60000000) t(i) group by k order by k
\`\`\`

<BigValue data="slow" column="n" title="Rows" />

<BarChart data="slow" x="k" y="n" height={200} />

<Table data="slow" />

The paragraph after the table moves with every block above it.
`;

let projectDir: string;
let dev: DevServer;

test.beforeAll(async () => {
  projectDir = mkdtempSync(join(tmpdir(), "biac-skeletons-"));
  copyShippedProject(projectDir);
  writeFileSync(join(projectDir, "pages/slow-aggregates.md"), SLOW_PAGE);
  dev = await startDevServer(projectDir);
});

test.afterAll(async () => {
  await dev.stop();
  rmSync(projectDir, { recursive: true, force: true });
});

/** Every block `main` lays out, top and height — the page's skeleton of space. */
async function blockGeometry(
  page: Page,
): Promise<{ top: number; height: number }[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("main > *")]
      .filter((element) => element.getBoundingClientRect().height > 0)
      .map((element) => {
        const box = element.getBoundingClientRect();
        return {
          top: Math.round((box.top + window.scrollY) * 100) / 100,
          height: Math.round(box.height * 100) / 100,
        };
      }),
  );
}

/** Installs Chromium's layout-shift observer before the page runs. */
async function observeLayoutShifts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as { __shifts: number[] }).__shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) shifts.push(entry.value);
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

function loadingBars(page: Page) {
  return page.locator("[data-skeleton]");
}

test("all three widget faces shimmer with a visible status and settle without moving the page", async ({
  page,
}) => {
  const errors = collectConsoleErrors(page);
  await observeLayoutShifts(page);
  await installCrossfilterProbe(page);
  await page.goto(`${dev.url}slow-aggregates`);
  await waitForWorkerRequest(page, "POLL_PENDING_QUERY");
  await page.evaluate(() => document.fonts.ready);

  // Arrange: one busy region per widget — KPI, chart and table.
  const statuses = page.getByRole("status", { name: "Loading query result" });
  await expect(statuses).toHaveCount(3);
  for (const status of await statuses.all()) {
    await expect(status).toHaveAttribute("aria-busy", "true");
    await expect(status.getByText("Loading…")).toBeVisible();
  }

  // Act/Assert: the shimmer is a moving gradient, not an opacity pulse.
  const bar = loadingBars(page).first();
  const shimmer = await bar.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      image: style.backgroundImage,
      animation: style.animationName,
      duration: style.animationDuration,
    };
  });
  expect(shimmer.image).toContain("linear-gradient");
  expect(shimmer.animation).toContain("shimmer");
  expect(shimmer.duration).not.toBe("0s");

  const before = await blockGeometry(page);

  // Act: let the slow query land.
  await expect(page.getByRole("table")).toBeVisible({ timeout: 60_000 });
  await expect(statuses).toHaveCount(0);
  await page.getByText("The paragraph after the table").waitFor();

  // Assert: every block kept its top and its height, so content below the
  // skeleton never jumped when the data arrived.
  const after = await blockGeometry(page);
  expect(after).toHaveLength(before.length);
  for (const [index, block] of after.entries()) {
    expect(
      Math.abs(block.top - (before[index]?.top ?? 0)),
      `block ${index} moved on settle`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(block.height - (before[index]?.height ?? 0)),
      `block ${index} resized on settle: ${before[index]?.height} → ${block.height}`,
    ).toBeLessThanOrEqual(1);
  }
  const cls = await page.evaluate(() =>
    (window as unknown as { __shifts: number[] }).__shifts.reduce(
      (total, value) => total + value,
      0,
    ),
  );
  expect(cls, "cumulative layout shift on settle").toBeLessThan(0.05);
  expect(errors).toEqual([]);
});

test("the skeleton stands still under prefers-reduced-motion and stays visible", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installCrossfilterProbe(page);
  await page.goto(`${dev.url}slow-aggregates`);
  await waitForWorkerRequest(page, "POLL_PENDING_QUERY");

  const statuses = page.getByRole("status", { name: "Loading query result" });
  await expect(statuses).toHaveCount(3);
  const bar = loadingBars(page).first();
  await expect(bar).toBeVisible();
  const still = await bar.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      animation: style.animationName,
      image: style.backgroundImage,
      width: element.getBoundingClientRect().width,
    };
  });
  expect(still.animation).toBe("none");
  expect(still.image).toContain("linear-gradient");
  expect(still.width).toBeGreaterThan(0);
});
