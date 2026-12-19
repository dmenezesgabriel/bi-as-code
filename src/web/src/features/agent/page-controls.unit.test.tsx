import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { FakeFilterUrlPort } from "../filters/fake-url-port";
import { Filters } from "../filters/filters";
import { MarkdownPage } from "../pages/markdown-page";
import { compiledPage } from "../pages/page-module.fixture";
import {
  readPageControls,
  registerPageFilters,
  registerPageRouter,
  type PageRouterControls,
} from "./page-controls";

class FakePageRouterControls implements PageRouterControls {
  readonly navigated: string[] = [];
  reloads = 0;
  route = "/";

  navigate(route: string): void {
    this.navigated.push(route);
  }

  reload(): void {
    this.reloads += 1;
  }

  currentRoute(): string {
    return this.route;
  }
}

afterEach(() => {
  cleanup();
});

describe("page controls registry", () => {
  it("reports nothing registered before a page or router mounts", () => {
    expect(readPageControls().router).toBeUndefined();
    expect(readPageControls().filters).toBeUndefined();
  });

  it("exposes the registered router controls until they are disposed", () => {
    const controls = new FakePageRouterControls();
    const dispose = registerPageRouter(controls);

    const read = readPageControls();
    expect(read.router).toBe(controls);
    read.router?.navigate("/regional-orders");
    read.router?.reload();
    expect(controls.navigated).toEqual(["/regional-orders"]);
    expect(controls.reloads).toBe(1);
    expect(read.router?.currentRoute()).toBe("/");

    dispose();
    expect(readPageControls().router).toBeUndefined();
  });

  it("replaces a previous registration and lets the old disposer leave the new one", () => {
    const first = new FakePageRouterControls();
    const second = new FakePageRouterControls();
    const disposeFirst = registerPageRouter(first);
    const disposeSecond = registerPageRouter(second);

    expect(readPageControls().router).toBe(second);
    disposeFirst();
    expect(readPageControls().router).toBe(second);
    disposeSecond();
    expect(readPageControls().router).toBeUndefined();
  });

  it("disposes the router and the filters independently", () => {
    const controls = new FakePageRouterControls();
    const filters = new Filters(new FakeFilterUrlPort(""));
    const disposeRouter = registerPageRouter(controls);
    const disposeFilters = registerPageFilters(filters);

    expect(readPageControls()).toEqual({ router: controls, filters });

    disposeRouter();
    expect(readPageControls()).toEqual({ filters });

    disposeFilters();
    expect(readPageControls().router).toBeUndefined();
    expect(readPageControls().filters).toBeUndefined();
  });
});

describe("MarkdownPage page-control registration", () => {
  function renderMarkdownPage(register?: (filters: Filters) => () => void) {
    const router = createRouter({
      routeTree: createRootRoute({
        component: () => (
          <MarkdownPage
            page={compiledPage({ default: () => <p>page body</p> })}
            siteTitle="biac"
            registerPageFilters={register}
          />
        ),
      }),
      history: createMemoryHistory(),
    });
    return render(<RouterProvider router={router} />);
  }

  it("registers the mounted page filters and unregisters them on unmount", async () => {
    const { unmount } = renderMarkdownPage(registerPageFilters);

    await waitFor(() =>
      expect(readPageControls().filters).toBeInstanceOf(Filters),
    );

    unmount();
    expect(readPageControls().filters).toBeUndefined();
  });

  it("leaves the registry untouched when no dev registration is passed", () => {
    renderMarkdownPage();
    expect(readPageControls().filters).toBeUndefined();
  });
});
