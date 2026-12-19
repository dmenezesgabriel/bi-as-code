import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { PageFiltersResult, PageRouteResult } from "@contract/agent";
import {
  CLEAR_FILTER_TOOL,
  LIST_FILTERS_TOOL,
  OPEN_PAGE_TOOL,
  SET_FILTER_TOOL,
} from "@contract/page-controls";
import { FakeFilterUrlPort } from "../filters/fake-url-port";
import { Filters } from "../filters/filters";
import type { AgentBridgeHandlers } from "./agent-bridge";
import { pageControlHandlers } from "./page-control-handlers";
import type { PageRouterControls } from "./page-controls";

class FakeRouter implements PageRouterControls {
  readonly navigated: string[] = [];
  route = "/start";

  navigate(route: string): void {
    this.navigated.push(route);
    this.route = route;
  }

  reload(): void {}

  currentRoute(): string {
    return this.route;
  }
}

function setup() {
  const router = new FakeRouter();
  const port = new FakeFilterUrlPort("");
  const filters = new Filters(port);
  const handlers: AgentBridgeHandlers = pageControlHandlers(() => ({
    router,
    filters,
  }));
  return { router, port, filters, handlers };
}

async function invoke<T>(
  handlers: AgentBridgeHandlers,
  method: string,
  params: unknown = {},
): Promise<T> {
  const handler = handlers[method];
  if (handler === undefined) throw new Error(`missing handler ${method}`);
  return (await handler(params)) as T;
}

describe("pageControlHandlers — properties", () => {
  it("navigates to a normalized route that always starts with a slash", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), async (route) => {
        const { router, handlers } = setup();

        const result = await invoke<PageRouteResult>(
          handlers,
          OPEN_PAGE_TOOL.name,
          { route },
        );

        expect(router.navigated).toEqual([result.route]);
        expect(result.route.startsWith("/")).toBe(true);
        expect(result.route).toBe(route.startsWith("/") ? route : `/${route}`);
      }),
    );
  });

  it("round-trips any non-empty filter value through set_filter, list_filters and clear_filter", async () => {
    const idArbitrary = fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/);
    const valueArbitrary = fc.string({ minLength: 1 });

    await fc.assert(
      fc.asyncProperty(idArbitrary, valueArbitrary, async (id, value) => {
        const { filters, port, handlers } = setup();
        filters.ensure(id);

        const set = await invoke<PageFiltersResult>(
          handlers,
          SET_FILTER_TOOL.name,
          { id, value },
        );
        const list = await invoke<PageFiltersResult>(
          handlers,
          LIST_FILTERS_TOOL.name,
        );
        const cleared = await invoke<PageFiltersResult>(
          handlers,
          CLEAR_FILTER_TOOL.name,
          { id },
        );

        expect(set.filters).toContainEqual({
          id,
          serializedValue: value,
          applied: true,
        });
        expect(list.filters).toContainEqual({
          id,
          serializedValue: value,
          applied: true,
        });
        expect(port.written.at(-1)?.searchParams.get(id)).toBeNull();
        expect(cleared.filters).toContainEqual({
          id,
          serializedValue: undefined,
          applied: false,
        });
      }),
    );
  });
});
