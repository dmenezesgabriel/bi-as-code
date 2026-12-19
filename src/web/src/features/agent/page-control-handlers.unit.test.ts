import { describe, expect, it } from "vitest";
import type { PageFiltersResult, PageRouteResult } from "@contract/agent";
import {
  CLEAR_FILTER_TOOL,
  LIST_FILTERS_TOOL,
  OPEN_PAGE_TOOL,
  PAGE_CONTROL_TOOLS,
  RELOAD_PAGE_TOOL,
  RESET_FILTERS_TOOL,
  SET_FILTER_TOOL,
} from "@contract/page-controls";
import { FakeFilterUrlPort } from "../filters/fake-url-port";
import { Filters } from "../filters/filters";
import type { AgentBridgeHandlers } from "./agent-bridge";
import { pageControlHandlers } from "./page-control-handlers";
import type { MountedPageControls, PageRouterControls } from "./page-controls";

class FakeRouter implements PageRouterControls {
  readonly navigated: string[] = [];
  reloads = 0;
  route = "/weekly-review";

  navigate(route: string): void {
    this.navigated.push(route);
    this.route = route;
  }

  reload(): void {
    this.reloads += 1;
  }

  currentRoute(): string {
    return this.route;
  }
}

class FakeControls {
  constructor(
    readonly router: PageRouterControls | undefined,
    readonly filters: Filters | undefined,
  ) {}

  read(): MountedPageControls {
    return { router: this.router, filters: this.filters };
  }
}

function handlersFor(
  router: PageRouterControls | undefined,
  filters: Filters | undefined,
): AgentBridgeHandlers {
  const controls = new FakeControls(router, filters);
  return pageControlHandlers(() => controls.read());
}

async function call<T>(
  handlers: AgentBridgeHandlers,
  method: string,
  params: unknown = {},
): Promise<T> {
  const handler = handlers[method];
  if (handler === undefined) throw new Error(`missing handler ${method}`);
  return (await handler(params)) as T;
}

function waitOneMacrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("pageControlHandlers", () => {
  it("registers a handler for every tool the contract defines", () => {
    const handlers = pageControlHandlers(() => ({}));

    expect(Object.keys(handlers).sort()).toEqual(
      PAGE_CONTROL_TOOLS.map((tool) => tool.name).sort(),
    );
  });

  it("navigates to an open_page route, adding a missing leading slash", async () => {
    const router = new FakeRouter();
    const handlers = handlersFor(router, undefined);

    const result = await call<PageRouteResult>(handlers, OPEN_PAGE_TOOL.name, {
      route: "regional-orders",
    });

    expect(router.navigated).toEqual(["/regional-orders"]);
    expect(result).toEqual({ route: "/regional-orders" });
  });

  it("keeps an open_page route that already starts with a slash", async () => {
    const router = new FakeRouter();
    const handlers = handlersFor(router, undefined);

    const result = await call<PageRouteResult>(handlers, OPEN_PAGE_TOOL.name, {
      route: "/regional-orders?region=West",
    });

    expect(router.navigated).toEqual(["/regional-orders?region=West"]);
    expect(result).toEqual({ route: "/regional-orders?region=West" });
  });

  it("replies to reload_page before reloading the current route", async () => {
    const router = new FakeRouter();
    const handlers = handlersFor(router, undefined);

    const result = await call<PageRouteResult>(handlers, "reload_page", {});
    expect(router.reloads).toBe(0);
    expect(result).toEqual({ route: "/weekly-review" });

    await waitOneMacrotask();
    expect(router.reloads).toBe(1);
  });

  it("lists the page route and each filter's serialized value and applied state", async () => {
    const router = new FakeRouter();
    const port = new FakeFilterUrlPort("?region=West&span=last+7+days");
    const filters = new Filters(port);
    filters.ensure("region");
    filters.ensure("span", { column: false });
    filters.ensure("year");
    const handlers = handlersFor(router, filters);

    const result = await call<PageFiltersResult>(
      handlers,
      LIST_FILTERS_TOOL.name,
    );

    expect(result.route).toBe("/weekly-review");
    expect(result.filters).toEqual([
      { id: "region", serializedValue: "West", applied: true },
      { id: "span", serializedValue: "last 7 days", applied: true },
      { id: "year", serializedValue: undefined, applied: false },
    ]);
  });

  it("sets a filter from its URL-param form, writing the URL and returning the new state", async () => {
    const router = new FakeRouter();
    const port = new FakeFilterUrlPort("");
    const filters = new Filters(port);
    filters.ensure("region");
    const handlers = handlersFor(router, filters);

    const result = await call<PageFiltersResult>(
      handlers,
      SET_FILTER_TOOL.name,
      { id: "region", value: "West" },
    );

    expect(filters.get("region")?.value).toBe("West");
    expect(port.written.at(-1)?.searchParams.get("region")).toBe("West");
    expect(result.filters).toEqual([
      { id: "region", serializedValue: "West", applied: true },
    ]);
  });

  it("sets a {{params.*}} input (column: false) so its query sees the held value", async () => {
    const router = new FakeRouter();
    const port = new FakeFilterUrlPort("");
    const filters = new Filters(port);
    filters.ensure("span", { column: false });
    const handlers = handlersFor(router, filters);

    await call<PageFiltersResult>(handlers, SET_FILTER_TOOL.name, {
      id: "span",
      value: "last 30 days",
    });

    expect(filters.heldParams()).toEqual({ span: "last 30 days" });
    expect(port.written.at(-1)?.searchParams.get("span")).toBe("last 30 days");
  });

  it("names the unknown id and the available ids when set_filter misses", async () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("region");
    filters.ensure("span", { column: false });
    const handlers = handlersFor(new FakeRouter(), filters);

    await expect(
      call(handlers, SET_FILTER_TOOL.name, { id: "island", value: "Dream" }),
    ).rejects.toThrow(
      /Unknown filter id "island".*available ids: region, span/,
    );
  });

  it("clears one filter, deleting its URL param, and returns the new state", async () => {
    const router = new FakeRouter();
    const port = new FakeFilterUrlPort("?region=West&year=2008");
    const filters = new Filters(port);
    filters.ensure("region");
    filters.ensure("year");
    const handlers = handlersFor(router, filters);

    const result = await call<PageFiltersResult>(
      handlers,
      CLEAR_FILTER_TOOL.name,
      { id: "region" },
    );

    expect(filters.get("region")?.value).toBeUndefined();
    expect(port.read()?.searchParams.get("region")).toBeNull();
    expect(port.read()?.searchParams.get("year")).toBe("2008");
    expect(result.filters).toEqual([
      { id: "region", serializedValue: undefined, applied: false },
      { id: "year", serializedValue: "2008", applied: true },
    ]);
  });

  it("names the unknown id and the available ids when clear_filter misses", async () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    filters.ensure("region");
    const handlers = handlersFor(new FakeRouter(), filters);

    await expect(
      call(handlers, CLEAR_FILTER_TOOL.name, { id: "island" }),
    ).rejects.toThrow(/Unknown filter id "island".*available ids: region/);
  });

  it("reports none as the available ids when the page has no filters", async () => {
    const filters = new Filters(new FakeFilterUrlPort(""));
    const handlers = handlersFor(new FakeRouter(), filters);

    await expect(
      call(handlers, SET_FILTER_TOOL.name, { id: "region", value: "West" }),
    ).rejects.toThrow(/available ids: none/);
  });

  it("resets every filter on reset_filters and returns the cleared state", async () => {
    const router = new FakeRouter();
    const port = new FakeFilterUrlPort("?region=West&island=Dream");
    const filters = new Filters(port);
    filters.ensure("region");
    filters.ensure("island", { column: false });
    const handlers = handlersFor(router, filters);

    const result = await call<PageFiltersResult>(
      handlers,
      RESET_FILTERS_TOOL.name,
      {},
    );

    expect(port.read()?.searchParams.toString()).toBe("");
    expect(result.filters).toEqual([
      { id: "region", serializedValue: undefined, applied: false },
      { id: "island", serializedValue: undefined, applied: false },
    ]);
  });

  it("reports a missing page router with a structured error", async () => {
    const handlers = handlersFor(
      undefined,
      new Filters(new FakeFilterUrlPort("")),
    );

    await expect(
      call(handlers, OPEN_PAGE_TOOL.name, { route: "/" }),
    ).rejects.toThrow(/No page router is mounted/);
    await expect(call(handlers, RELOAD_PAGE_TOOL.name)).rejects.toThrow(
      /No page router is mounted/,
    );
  });

  it("reports missing page filters on filter tools and leaves navigation working", async () => {
    const router = new FakeRouter();
    const handlers = handlersFor(router, undefined);

    await expect(call(handlers, LIST_FILTERS_TOOL.name)).rejects.toThrow(
      /No page filters are mounted/,
    );
    await expect(
      call(handlers, SET_FILTER_TOOL.name, { id: "region", value: "West" }),
    ).rejects.toThrow(/No page filters are mounted/);
    await expect(
      call(handlers, OPEN_PAGE_TOOL.name, { route: "/regional-orders" }),
    ).resolves.toEqual({ route: "/regional-orders" });
  });
});
