import type { Locator, Page } from "@playwright/test";
import type {
  PageFiltersResult,
  PageRouteResult,
} from "../../src/contract/agent.js";
import { connectMcpClient, toolText } from "../lib/mcp-client.js";
import {
  collectConsoleErrors,
  expect,
  test,
  urlParam,
} from "./dev-server.fixture.js";
import {
  WEEKLY_REVIEW_CHART_COUNT,
  optionAt,
  readyCharts,
} from "./echart-hosts.js";
import { openWeeklyReview } from "./weekly-review.js";

type McpClient = Awaited<ReturnType<typeof connectMcpClient>>;

const WEEKLY_REVIEW_FILTER_IDS = [
  "amount",
  "large_orders",
  "order",
  "ordered",
  "orders_filter",
  "q",
  "region",
];

/** The live table over `order_detail`, the `<Table>` widget's root wrapper. */
function orderDetailTable(page: Page): Locator {
  return page
    .locator("div.overflow-x-auto", {
      has: page.getByRole("columnheader", { name: "Order ID" }),
    })
    .locator("..");
}

async function callJson<T>(
  client: McpClient,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).toBeUndefined();
  return JSON.parse(toolText(result)) as T;
}

async function callError(
  client: McpClient,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).toBe(true);
  return toolText(result);
}

async function openWeeklyReviewOverMcp(
  page: Page,
  client: McpClient,
): Promise<Locator> {
  const opened = await callJson<PageRouteResult>(client, "open_page", {
    route: "/weekly-review",
  });
  expect(opened).toEqual({ route: "/weekly-review" });
  await expect(page).toHaveURL(/\/weekly-review\/?$/);
  await expect(readyCharts(page)).toHaveCount(WEEKLY_REVIEW_CHART_COUNT);
  const table = orderDetailTable(page);
  await expect(table).toContainText("Page 1 of 36 · 355 rows");
  return table;
}

async function expectBareWeeklyReview(
  page: Page,
  table: Locator,
): Promise<void> {
  await expect.poll(() => urlParam(page, "region")).toBeNull();
  await expect.poll(() => urlParam(page, "large_orders")).toBeNull();
  await expect(table).toContainText("Page 1 of 36 · 355 rows");
}

function expectRegionCleared(result: PageFiltersResult): void {
  expect(result.filters.find((filter) => filter.id === "region")).toEqual({
    id: "region",
    applied: false,
  });
}

test("open_page, list_filters, set_filter, clear_filter and reset_filters drive the open page over MCP", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  const client = await connectMcpClient(biacDev.url);

  const noPage = await callError(client, "list_filters", {});
  expect(noPage).toContain(
    `No open biac page is connected; open ${biacDev.url}`,
  );

  await page.goto(biacDev.url);
  await expect(
    page.getByRole("heading", { name: "Orders overview" }),
  ).toBeVisible();

  const regional = await callJson<PageRouteResult>(client, "open_page", {
    route: "/regional-orders",
  });
  expect(regional).toEqual({ route: "/regional-orders" });
  await expect(page).toHaveURL(/\/regional-orders\/?$/);
  await expect(
    page.getByRole("heading", { name: "Regional orders" }),
  ).toBeVisible();

  const table = await openWeeklyReviewOverMcp(page, client);
  const listed = await callJson<PageFiltersResult>(client, "list_filters");
  expect(listed.route).toBe("/weekly-review");
  expect(listed.filters.map((filter) => filter.id).sort()).toEqual(
    WEEKLY_REVIEW_FILTER_IDS,
  );
  expect(listed.filters.every((filter) => !filter.applied)).toBe(true);
  expect(listed.filters.find((filter) => filter.id === "region")).toEqual({
    id: "region",
    applied: false,
  });

  const west = await callJson<PageFiltersResult>(client, "set_filter", {
    id: "region",
    value: "West",
  });
  expect(west.filters.find((filter) => filter.id === "region")).toEqual({
    id: "region",
    serializedValue: "West",
    applied: true,
  });
  await expect.poll(() => urlParam(page, "region")).toBe("West");
  await expect(table).toContainText("Page 1 of 14 · 140 rows");
  await expect(page.getByRole("combobox", { name: "Region" })).toHaveText(
    "West",
  );
  await expect
    .poll(async () => (await optionAt(page, 0)).xAxis[0]?.data)
    .toEqual(["West"]);

  const cleared = await callJson<PageFiltersResult>(client, "clear_filter", {
    id: "region",
  });
  expectRegionCleared(cleared);
  await expectBareWeeklyReview(page, table);
  await expect(page.getByRole("combobox", { name: "Region" })).toHaveText(
    "Select Region",
  );
  await expect
    .poll(async () => (await optionAt(page, 0)).xAxis[0]?.data)
    .toEqual(["West", "North", "South"]);

  await callJson<PageFiltersResult>(client, "set_filter", {
    id: "region",
    value: "West",
  });
  await callJson<PageFiltersResult>(client, "set_filter", {
    id: "large_orders",
    value: "true",
  });
  const reset = await callJson<PageFiltersResult>(client, "reset_filters");
  expect(reset.filters.every((filter) => !filter.applied)).toBe(true);
  expectRegionCleared(reset);
  await expectBareWeeklyReview(page, table);

  const unknown = await callError(client, "set_filter", {
    id: "nope",
    value: "West",
  });
  expect(unknown).toContain("nope");
  expect(unknown).toContain("region");
  expect(unknown).toContain("order");

  await client.close();
  expect(errors).toEqual([]);
});

test("set_filter re-queries {{params.*}} inputs and reload_page keeps the route and query state", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  await openWeeklyReview(page, biacDev.url, { resultTables: 6 });
  const table = orderDetailTable(page);
  await expect(table).toContainText("Page 1 of 36 · 355 rows");
  const client = await connectMcpClient(biacDev.url);

  const order = await callJson<PageFiltersResult>(client, "set_filter", {
    id: "order",
    value: "42",
  });
  expect(order.filters.find((filter) => filter.id === "order")).toEqual({
    id: "order",
    serializedValue: "42",
    applied: true,
  });
  await expect.poll(() => urlParam(page, "order")).toBe("42");
  await expect(page.getByLabel("Order id", { exact: true })).toHaveValue("42");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("South");

  await callJson<PageFiltersResult>(client, "set_filter", {
    id: "large_orders",
    value: "true",
  });
  await expect.poll(() => urlParam(page, "large_orders")).toBe("true");
  await expect(page.getByText("0 rows", { exact: true })).toBeVisible();

  const navigated = page.waitForEvent("framenavigated");
  const reloaded = await callJson<PageRouteResult>(client, "reload_page");
  expect(reloaded).toEqual({ route: "/weekly-review" });
  await navigated;
  expect([urlParam(page, "order"), urlParam(page, "large_orders")]).toEqual([
    "42",
    "true",
  ]);
  const orderInput = page.getByLabel("Order id", { exact: true });
  await expect(orderInput).toHaveValue("42");
  expect(
    await page.getByRole("switch", { name: "Large orders only" }).isChecked(),
  ).toBe(true);
  await expect(page.getByText("0 rows", { exact: true })).toBeVisible();

  await callJson<PageFiltersResult>(client, "reset_filters");
  await expect.poll(() => urlParam(page, "order")).toBeNull();
  await expect.poll(() => urlParam(page, "large_orders")).toBeNull();
  await expect(page.getByLabel("Order id", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("switch", { name: "Large orders only" }),
  ).not.toBeChecked();
  await expect(table).toContainText("Page 1 of 36 · 355 rows");

  await client.close();
  expect(errors).toEqual([]);
});
