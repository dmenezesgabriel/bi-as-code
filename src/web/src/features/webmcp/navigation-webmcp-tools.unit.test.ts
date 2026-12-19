import { describe, expect, it } from "vitest";
import type { NavTree } from "@contract/manifest";
import {
  navigationPages,
  navigationWebMcpTools,
} from "./navigation-webmcp-tools";
import { FakeNavigationPort, toolNamed } from "./webmcp.fixture";

function waitOneMacrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("navigationPages", () => {
  it("flattens the sidebar tree in its displayed order", () => {
    const tree: NavTree = {
      rootPages: [
        { name: "Home", href: "/" },
        { name: "Weekly review", href: "/weekly-review" },
      ],
      directories: [
        {
          id: "nested",
          name: "Nested",
          pages: [{ name: "Allocation", href: "/nested/allocation" }],
        },
      ],
    };

    expect(navigationPages(tree)).toEqual([
      { route: "/", title: "Home" },
      { route: "/weekly-review", title: "Weekly review" },
      { route: "/nested/allocation", title: "Allocation" },
    ]);
  });
});

describe("navigationWebMcpTools", () => {
  it("exposes list_pages, open_page and reload_page with the shared schemas", () => {
    const tools = navigationWebMcpTools(new FakeNavigationPort());

    expect(tools.map((tool) => tool.name)).toEqual([
      "list_pages",
      "open_page",
      "reload_page",
    ]);
    expect(toolNamed(tools, "open_page").inputSchema).toEqual({
      type: "object",
      properties: {
        route: {
          type: "string",
          description:
            'Page route with a leading slash, for example "/regional-orders"',
        },
      },
      required: ["route"],
      additionalProperties: false,
    });
    expect(toolNamed(tools, "reload_page").inputSchema).toEqual({
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    });
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(0);
    }
  });

  it("lists the mounted router's pages with their sidebar titles", async () => {
    const port = new FakeNavigationPort();
    const list = toolNamed(navigationWebMcpTools(port), "list_pages");

    expect(await list.execute({})).toEqual({ pages: port.pages });
  });

  it("opens a page with or without a leading slash and returns the route", async () => {
    const port = new FakeNavigationPort();
    const open = toolNamed(navigationWebMcpTools(port), "open_page");

    expect(await open.execute({ route: "nested/page" })).toEqual({
      route: "/nested/page",
    });
    expect(await open.execute({ route: "/weekly-review" })).toEqual({
      route: "/weekly-review",
    });
    expect(port.navigated).toEqual(["/nested/page", "/weekly-review"]);
  });

  it("rejects invalid open_page params naming the tool and expected shape", async () => {
    const open = toolNamed(
      navigationWebMcpTools(new FakeNavigationPort()),
      "open_page",
    );

    await expect(Promise.resolve(open.execute({ route: 7 }))).rejects.toThrow(
      /open_page route 7; expected a string/,
    );
    await expect(Promise.resolve(open.execute({}))).rejects.toThrow(
      /open_page route undefined/,
    );
  });

  it("replies to reload_page with the current route before reloading", async () => {
    const port = new FakeNavigationPort();
    const reload = toolNamed(navigationWebMcpTools(port), "reload_page");

    const result = await reload.execute({});
    expect(result).toEqual({ route: "/weekly-review" });
    expect(port.reloads).toBe(0);

    await waitOneMacrotask();
    expect(port.reloads).toBe(1);
  });
});
