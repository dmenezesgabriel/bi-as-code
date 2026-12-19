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
import { expectCheckedLanguage } from "./language-menu.js";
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
  "list_tables",
  "open_page",
  "paginate_table",
  "read_chrome",
  "reload_page",
  "reset_filters",
  "search_pages",
  "set_filter",
  "set_language",
  "set_theme",
  "sort_table",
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

async function callToolRejects(
  page: Page,
  name: string,
  input: Readonly<Record<string, unknown>>,
): Promise<boolean> {
  try {
    await callTool(page, name, input);
    return false;
  } catch {
    return true;
  }
}

async function reloadWeeklyReview(
  page: Page,
  heading = "Weekly review",
): Promise<void> {
  const reloaded = page.waitForEvent("load", { timeout: 20_000 });
  expect(await callTool(page, "reload_page")).toEqual({
    route: "/weekly-review",
  });
  await reloaded;
  await expect(
    page.getByRole("heading", { level: 1, name: heading }),
  ).toBeVisible();
}

/** The first three body rows' text, to compare a tool call with a click. */
async function firstRows(table: Locator): Promise<string[]> {
  return table
    .locator("tbody tr")
    .evaluateAll((rows) =>
      rows
        .slice(0, 3)
        .map((row) => (row as HTMLElement).innerText.replace(/\s+/g, " ")),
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

  test("search tools type into the sidebar box and open a ranked match", async ({
    page,
  }) => {
    test.slow();
    const errors = await openPolyfilledWeeklyReview(page, preview.preview.url);
    const nav = page.getByRole("navigation", { name: "Site navigation" });
    const box = nav.getByRole("combobox", { name: "Search pages" });
    const results = nav.getByRole("option");
    await expect(box).toBeVisible();

    const answer = await callTool(page, "search_pages", {
      query: "fulfilment",
    });
    const match = {
      query: "fulfilment",
      results: [{ route: "/nested/allocation", title: "Allocation" }],
    };
    expect(answer).toEqual(match);
    await expect(box).toHaveValue("fulfilment");
    await expect(results).toHaveText(["Allocation"]);
    await expect(nav.getByRole("status")).toHaveText("1 result");
    await expect(nav.getByRole("link", { name: "Weekly review" })).toBeHidden();

    // Typing the same text shows the box, list and status the tool showed.
    await box.fill("");
    await expect(results).toHaveCount(0);
    await box.fill("fulfilment");
    await expect(results).toHaveText(["Allocation"]);
    expect({
      value: await box.inputValue(),
      status: await nav.getByRole("status").innerText(),
    }).toEqual({ value: "fulfilment", status: "1 result" });

    await callTool(page, "open_page", { route: match.results[0]!.route });
    await expect(page).toHaveURL(/\/nested\/allocation\/$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Allocation" }),
    ).toBeVisible();

    await callTool(page, "open_page", { route: "/weekly-review" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Weekly review" }),
    ).toBeVisible();
    expect(await callTool(page, "search_pages", { query: "" })).toEqual({
      query: "",
      results: [],
    });
    await expect(box).toHaveValue("");
    await expect(results).toHaveCount(0);
    await expect(
      nav.getByRole("link", { name: "Weekly review" }),
    ).toBeVisible();
    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);
    expect(errors).toEqual([]);
  });

  test("the filter-backed search input is one filter the tools set as typing does", async ({
    page,
  }) => {
    test.slow();
    const errors = await openPolyfilledWeeklyReview(page, preview.preview.url);
    const table = orderDetailTable(page);
    const search = page.getByRole("searchbox", { name: "Search regions" });
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    expect(await callTool(page, "list_filters")).toEqual({
      filters: expect.arrayContaining([
        expect.objectContaining({ id: "q", applied: false }),
      ]),
    });

    await callTool(page, "set_filter", { id: "q", value: "West" });
    await expect.poll(() => urlParam(page, "q")).toBe("West");
    await expect(search).toHaveValue("West");
    await expect(table).toContainText("Page 1 of 14 · 140 rows");
    const toolEffect = {
      url: page.url(),
      rows: await firstRows(table),
      table: await table.innerText(),
    };

    expect(await callTool(page, "clear_filter", { id: "q" })).toEqual({
      filters: expect.arrayContaining([
        expect.objectContaining({ id: "q", applied: false }),
      ]),
    });
    await expect.poll(() => urlParam(page, "q")).toBeNull();
    await expect(search).toHaveValue("");
    await expect(table).toContainText("Page 1 of 36 · 355 rows");

    await search.fill("West");
    await search.press("Enter");
    await expect.poll(() => urlParam(page, "q")).toBe("West");
    await expect(table).toContainText("Page 1 of 14 · 140 rows");
    expect({
      url: page.url(),
      rows: await firstRows(table),
      table: await table.innerText(),
    }).toEqual(toolEffect);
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

    await reloadWeeklyReview(page);
    await expect.poll(() => urlParam(page, "region")).toBe("West");
    expect((await webMcpTools(page)).map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["list_pages", "open_page", "reload_page"]),
    );
    expect(errors).toEqual([]);
  });

  test("table tools sort and paginate the preview page exactly as a click does", async ({
    page,
  }) => {
    test.slow();
    const errors = await openPolyfilledWeeklyReview(page, preview.preview.url);
    await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
    const table = orderDetailTable(page);
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);

    interface ListedTable {
      id: string;
      name: string;
      columns: { id: string; title: string }[];
      sort: { column: string; direction: string } | null;
      page: number;
      pageCount: number;
      rowCount: number;
    }
    const listed = (await callTool(page, "list_tables")) as {
      tables: ListedTable[];
    };
    const detail = listed.tables.find((entry) => entry.id === "order_detail");
    expect(detail).toMatchObject({
      name: "order_detail",
      sort: null,
      page: 1,
      pageCount: 36,
      rowCount: 355,
    });
    expect(detail?.columns.map((column) => column.id)).toEqual([
      "order_id",
      "order_date",
      "region",
      "amount",
    ]);

    const header = table.getByRole("columnheader", { name: "Amount" });
    const sorted = await callTool(page, "sort_table", {
      table: "order_detail",
      column: "amount",
      direction: "asc",
    });
    expect(sorted).toMatchObject({
      table: {
        id: "order_detail",
        sort: { column: "amount", direction: "asc" },
        page: 1,
      },
    });
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    const toolSorted = await firstRows(table);

    await callTool(page, "sort_table", {
      table: "order_detail",
      column: "amount",
      direction: "none",
    });
    await expect(header).toHaveAttribute("aria-sort", "none");
    await table.getByRole("button", { name: "Amount" }).click();
    await expect(header).toHaveAttribute("aria-sort", "descending");
    await table.getByRole("button", { name: "Amount" }).click();
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(await firstRows(table)).toEqual(toolSorted);

    const paged = await callTool(page, "paginate_table", {
      table: "order_detail",
      page: 2,
    });
    expect(paged).toMatchObject({ table: { page: 2, pageCount: 36 } });
    await expect(table).toContainText("Page 2 of 36 · 355 rows");
    const toolPaged = await firstRows(table);

    await table.getByRole("button", { name: "First page" }).click();
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    await table.getByRole("button", { name: "Next page" }).click();
    await expect(table).toContainText("Page 2 of 36 · 355 rows");
    expect(await firstRows(table)).toEqual(toolPaged);

    expect(
      await callToolRejects(page, "sort_table", {
        table: "order_detail",
        column: "revenue",
        direction: "asc",
      }),
    ).toBe(true);
    expect(
      await callToolRejects(page, "paginate_table", {
        table: "order_detail",
        page: 99,
      }),
    ).toBe(true);
    await expect(table).toContainText("Page 2 of 36 · 355 rows");

    await reloadWeeklyReview(page);
    await expect(table).toContainText("Page 1 of 36 · 355 rows");
    await expect(header).toHaveAttribute("aria-sort", "none");
    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);
    expect(errors).toEqual([]);
  });

  test("chrome tools set the theme and language exactly as the header controls do", async ({
    page,
  }) => {
    test.slow();
    const errors = await openPolyfilledWeeklyReview(page, preview.preview.url);
    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);

    expect(await callTool(page, "read_chrome")).toEqual({
      theme: "light",
      language: "en",
      languages: ["en", "fr"],
    });

    const applied = await callTool(page, "set_theme", { mode: "dark" });
    expect(applied).toMatchObject({ theme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(
      await page.evaluate(() => window.localStorage.getItem("biac.theme")),
    ).toBe("dark");
    const toolTheme = await page.evaluate(
      () => document.documentElement.className,
    );

    await page.getByRole("button", { name: "Switch to light mode" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    expect(await page.evaluate(() => document.documentElement.className)).toBe(
      toolTheme,
    );

    await callTool(page, "set_language", { language: "fr" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Revue hebdomadaire" }),
    ).toBeVisible();
    await expect.poll(() => urlParam(page, "lang")).toBe("fr");
    expect(
      await page.evaluate(() => [
        document.documentElement.lang,
        window.localStorage.getItem("biac.lang"),
      ]),
    ).toEqual(["fr", "fr"]);

    await expectCheckedLanguage(page, "Français");

    expect(
      await callToolRejects(page, "set_language", { language: "de" }),
    ).toBe(true);
    await expect.poll(() => urlParam(page, "lang")).toBe("fr");

    await reloadWeeklyReview(page, "Revue hebdomadaire");
    expect(await callTool(page, "read_chrome")).toMatchObject({
      theme: "dark",
      language: "fr",
    });
    expect(await webMcpToolNames(page)).toEqual(WEBMCP_TOOL_NAMES);
    expect(errors).toEqual([]);
  });
});
