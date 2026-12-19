import type { Locator, Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
  urlParam,
} from "./dev-server.fixture.js";
import {
  WEEKLY_REVIEW_CHART_COUNT,
  optionAt,
  readyCharts,
} from "./echart-hosts.js";
import { startShippedPreview, stopShippedPreview } from "./shipped-preview.js";
import { openWeeklyReview, pickWeeklyReviewRegion } from "./weekly-review.js";

const POLYFILL_PATH = fileURLToPath(
  new URL(
    "../../node_modules/@w3c/webmcp-polyfill/dist/polyfill.js",
    import.meta.url,
  ),
);

const WEBMCP_TOOL_NAMES = [
  "clear_filter",
  "list_filters",
  "list_pages",
  "open_page",
  "reload_page",
  "reset_filters",
  "set_filter",
].sort();

async function openPolyfilledWeeklyReview(
  page: Page,
  url: string,
): Promise<string[]> {
  await page.addInitScript({ path: POLYFILL_PATH });
  const errors = collectConsoleErrors(page);
  await openWeeklyReview(page, url, {
    heading: true,
    combobox: "Region",
    resultTables: 6,
  });
  return errors;
}

async function webMcpToolNames(page: Page): Promise<string[]> {
  return (await webMcpTools(page)).map((tool) => tool.name).sort();
}

interface WebMcpToolInfo {
  readonly name: string;
  readonly description: string;
}

function orderDetailTable(page: Page): Locator {
  return page
    .locator("div.overflow-x-auto", {
      has: page.getByRole("columnheader", { name: "Order ID" }),
    })
    .locator("..");
}

async function webMcpTools(page: Page): Promise<readonly WebMcpToolInfo[]> {
  return page.evaluate(async () => {
    interface Context {
      getTools(): Promise<{ name: string; description: string }[]>;
    }
    const context = (document as unknown as { modelContext?: Context })
      .modelContext;
    if (context === undefined) throw new Error("WebMCP context is missing");
    return (await context.getTools()).map(({ name, description }) => ({
      name,
      description,
    }));
  });
}

async function callTool(
  page: Page,
  name: string,
  input: Readonly<Record<string, unknown>> = {},
): Promise<unknown> {
  return page.evaluate(
    async ({ toolName, toolInput }) => {
      interface Tool {
        name: string;
      }
      interface Context {
        getTools(): Promise<Tool[]>;
        executeTool(
          tool: Tool,
          input?: Readonly<Record<string, unknown>>,
        ): Promise<unknown>;
      }
      const context = (document as unknown as { modelContext?: Context })
        .modelContext;
      if (context === undefined) throw new Error("WebMCP context is missing");
      const tool = (await context.getTools()).find(
        (candidate) => candidate.name === toolName,
      );
      if (tool === undefined)
        throw new Error(`WebMCP tool ${toolName} missing`);
      const raw = await context.executeTool(tool, toolInput);
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    },
    { toolName: name, toolInput: input },
  );
}

test.describe("WebMCP page controls in the production preview", () => {
  let preview: Awaited<ReturnType<typeof startShippedPreview>>;

  test.beforeAll(async () => {
    preview = await startShippedPreview("biac-webmcp-");
  });

  test.afterAll(async () => {
    await stopShippedPreview(preview);
  });

  test("a preview page without WebMCP renders with a clean console", async ({
    page,
  }) => {
    test.slow();
    const errors = collectConsoleErrors(page);

    await openWeeklyReview(page, preview.preview.url, { heading: true });

    expect(
      await page.evaluate(
        () =>
          "modelContext" in (document as unknown as Record<string, unknown>),
      ),
    ).toBe(false);
    expect(errors).toEqual([]);
  });

  test("filter tools drive the preview page exactly as a click does", async ({
    page,
  }) => {
    test.slow();
    const errors = await openPolyfilledWeeklyReview(page, preview.preview.url);
    await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
    const table = orderDetailTable(page);
    await expect(table).toContainText("Page 1 of 36 · 355 rows");

    const tools = await webMcpTools(page);
    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);
    expect(tools.every((tool) => tool.description.length > 0)).toBe(true);

    const listed = await callTool(page, "list_filters");
    expect(listed).toEqual({
      filters: expect.arrayContaining([
        expect.objectContaining({ id: "region", applied: false }),
        expect.objectContaining({ id: "large_orders", applied: false }),
      ]),
    });

    await callTool(page, "set_filter", { id: "region", value: "West" });
    await expect.poll(() => urlParam(page, "region")).toBe("West");
    await expect(page.getByRole("combobox", { name: "Region" })).toHaveText(
      "West",
    );
    await expect(table).toContainText("Page 1 of 14 · 140 rows");
    await expect
      .poll(async () => (await optionAt(page, 0)).xAxis[0]?.data)
      .toEqual(["West"]);
    const toolEffect = {
      url: page.url(),
      table: await table.innerText(),
      axis: (await optionAt(page, 0)).xAxis[0]?.data,
    };

    const cleared = await callTool(page, "clear_filter", { id: "region" });
    expect(cleared).toEqual({
      filters: expect.arrayContaining([
        expect.objectContaining({ id: "region", applied: false }),
      ]),
    });
    await expect.poll(() => urlParam(page, "region")).toBeNull();
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    await expect
      .poll(async () => (await optionAt(page, 0)).xAxis[0]?.data)
      .toEqual(["West", "North", "South"]);

    await pickWeeklyReviewRegion(page, "West");
    await expect(table).toContainText("Page 1 of 14 · 140 rows");
    await expect
      .poll(async () => (await optionAt(page, 0)).xAxis[0]?.data)
      .toEqual(["West"]);
    expect({
      url: page.url(),
      table: await table.innerText(),
      axis: (await optionAt(page, 0)).xAxis[0]?.data,
    }).toEqual(toolEffect);

    await callTool(page, "reset_filters");
    await expect.poll(() => urlParam(page, "region")).toBeNull();
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    expect(await resultTables(page).count()).toBe(6);
    expect(errors).toEqual([]);
  });

  test("navigation tools list sidebar pages, open a page, and reload the current route", async ({
    page,
  }) => {
    test.slow();
    const errors = await openPolyfilledWeeklyReview(page, preview.preview.url);

    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);

    const sidebarPages = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Site navigation"]');
      if (nav === null) throw new Error("sidebar nav is missing");
      return Array.from(nav.querySelectorAll("ul a")).map((anchor) => ({
        route:
          new URL((anchor as HTMLAnchorElement).href).pathname.replace(
            /\/$/,
            "",
          ) || "/",
        title: (anchor.textContent ?? "").trim(),
      }));
    });
    expect(sidebarPages.length).toBeGreaterThan(2);
    expect(await callTool(page, "list_pages")).toEqual({
      pages: sidebarPages,
    });

    expect(
      await callTool(page, "open_page", { route: "regional-orders" }),
    ).toEqual({ route: "/regional-orders" });
    await expect(page).toHaveURL(/\/regional-orders\/?$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Regional orders" }),
    ).toBeVisible();
    expect((await webMcpTools(page)).map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["list_pages", "open_page", "reload_page"]),
    );

    expect(
      await callTool(page, "open_page", { route: "/weekly-review" }),
    ).toEqual({ route: "/weekly-review" });
    await expect(page).toHaveURL(/\/weekly-review\/?$/);
    await callTool(page, "set_filter", { id: "region", value: "West" });
    await expect.poll(() => urlParam(page, "region")).toBe("West");

    const reloaded = page.waitForEvent("load", { timeout: 20_000 });
    expect(await callTool(page, "reload_page")).toEqual({
      route: "/weekly-review",
    });
    await reloaded;
    await expect(
      page.getByRole("heading", { level: 1, name: "Weekly review" }),
    ).toBeVisible();
    await expect.poll(() => urlParam(page, "region")).toBe("West");
    expect((await webMcpTools(page)).map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["list_pages", "open_page", "reload_page"]),
    );
    expect(errors).toEqual([]);
  });
});
