import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { NavTree } from "@contract/manifest";
import {
  navigationPages,
  navigationWebMcpTools,
  type PageNavigationPort,
  type WebMcpNavigationPage,
} from "./navigation-webmcp-tools";

const navPageArbitrary = fc.record({
  name: fc.string({ minLength: 1, maxLength: 30 }),
  href: fc.stringMatching(/^\/[a-z0-9/]{0,20}$/),
});

const directoryArbitrary = fc.record({
  id: fc.stringMatching(/^[a-z]{1,8}$/),
  name: fc.string({ minLength: 1, maxLength: 20 }),
  pages: fc.array(navPageArbitrary, { maxLength: 5 }),
});

const treeArbitrary: fc.Arbitrary<NavTree> = fc.record({
  rootPages: fc.array(navPageArbitrary, { maxLength: 5 }),
  directories: fc.array(directoryArbitrary, { maxLength: 3 }),
});

class RecordingNavigationPort implements PageNavigationPort {
  readonly navigated: string[] = [];

  constructor(
    readonly pages: readonly WebMcpNavigationPage[],
    private readonly current: string,
  ) {}

  navigate(route: string): void {
    this.navigated.push(route);
  }

  reload(): void {}

  currentRoute(): string {
    return this.current;
  }
}

describe("navigationWebMcpTools — properties", () => {
  it("lists every sidebar page in flattened order for any nav tree", () => {
    fc.assert(
      fc.property(treeArbitrary, (tree) => {
        const expected = [
          ...tree.rootPages.map((page) => ({
            route: page.href,
            title: page.name,
          })),
          ...tree.directories.flatMap((directory) =>
            directory.pages.map((page) => ({
              route: page.href,
              title: page.name,
            })),
          ),
        ];

        expect(navigationPages(tree)).toEqual(expected);
      }),
    );
  });

  it("normalizes any open_page route to one leading slash and navigates to it", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string(),
        fc.string({ minLength: 1, maxLength: 20 }),
        async (route, current) => {
          const port = new RecordingNavigationPort([], current);
          const tools = navigationWebMcpTools(port);
          const open = tools.find((tool) => tool.name === "open_page");
          if (open === undefined) throw new Error("missing open_page");

          const result = await open.execute({ route });

          const target = route.startsWith("/") ? route : `/${route}`;
          expect(result).toEqual({ route: target });
          expect(port.navigated).toEqual([target]);
        },
      ),
    );
  });
});
