import { useState, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import type { NavTree } from "virtual:biac-pages";
import type { BiacConfig } from "virtual:biac-config";
import type { DuckDbService } from "../data/data-service";
import { biacConfigFixture } from "./biac-config.fixture";
import { FakeDuckDb } from "../data/fake-duckdb";
import { DuckDbProvider } from "../data/runtime";
import { mountedView } from "../editor/editor-test-view";
import { FakePageSourcePort } from "../editor/fake-page-source-port";
import type { Filters } from "../filters/filters";
import { fixedLanguages } from "../chrome/declared-languages";
import type { DeclaredLanguages } from "../chrome/types";
import type { PageSourcePort } from "../editor/types";
import { FakeDataUpdates } from "./fake-data-updates";
import { buildPageRouter } from "./page-router";
import type { WebMcpTool } from "../webmcp/webmcp-context";
import {
  FakeWebMcpContext,
  installWebMcpContext,
  uninstallWebMcpContext,
} from "../webmcp/webmcp.fixture";
import type {
  CompiledPageModule,
  LoadablePageEntry,
  PageLayout,
  PageModule,
  SqlTableMap,
} from "./types";
import type { ConsolePageProps } from "../console/types";

function pageEntry(
  route: string,
  load: () => Promise<PageModule>,
): LoadablePageEntry {
  return {
    route,
    file: `pages${route === "/" ? "/index" : route}.md`,
    isIndex: route === "/",
    load,
  };
}

function textPage(text: string, title: string | null): CompiledPageModule {
  return {
    default: () => <p>{text}</p>,
    frontmatter: {},
    title,
    sqlBlocks: [],
    sqlTables: {},
    layout: {},
    brandCss: "",
  };
}

// A page whose body reads `--primary` once, on its first render, as a
// chart reads its tokens: it shows the colour the document held then.
function primaryPage(name: string, brandCss: string): CompiledPageModule {
  function PrimaryOnMount() {
    const [primary] = useState(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--primary")
        .trim(),
    );
    return (
      <p>
        {name} primary {primary}
      </p>
    );
  }
  return { ...textPage(name, name), default: PrimaryOnMount, brandCss };
}

function primaryRule(colour: string): string {
  return `:root,\n.light {\n  --primary: ${colour};\n}\n`;
}

function failedPage(message: string): PageModule {
  return {
    compileError: { file: "pages/index.md", message, line: 7, column: 1 },
  };
}

function chunkLoadError(): Error {
  return new TypeError(
    "Failed to fetch dynamically imported module: /assets/weekly-review.js",
  );
}

const homePage: CompiledPageModule = {
  default: ({ components }) => {
    const Anchor = components?.a ?? "a";
    return (
      <p>
        home body <Anchor href="/nested">go nested</Anchor>
      </p>
    );
  },
  frontmatter: { title: "Home" },
  title: "Home",
  sqlBlocks: [],
  sqlTables: {},
  layout: {},
  brandCss: "",
};

const pages: LoadablePageEntry[] = [
  pageEntry("/", async () => homePage),
  pageEntry("/nested", async () => textPage("nested body", "Nested")),
];

const site: BiacConfig = biacConfigFixture();

const navTree: NavTree = {
  rootPages: [{ name: "Home", href: "/" }],
  directories: [
    {
      id: "nested",
      name: "Nested",
      pages: [{ name: "Nested", href: "/nested" }],
    },
  ],
};

function renderRouter(
  entries: LoadablePageEntry[],
  initialPath: string,
  tree: NavTree = navTree,
  siteConfig: BiacConfig = site,
  db?: DuckDbService,
  pageSource?: PageSourcePort,
  dataUpdates?: FakeDataUpdates,
  languages?: DeclaredLanguages,
  reloadPage?: () => void,
  registerPageFilters?: (filters: Filters) => () => void,
  warmTables?: (tables: SqlTableMap) => void,
  loadConsole?: () => Promise<ComponentType<ConsolePageProps>>,
) {
  const router = buildPageRouter(
    entries,
    siteConfig,
    tree,
    createMemoryHistory({ initialEntries: [initialPath] }),
    pageSource,
    dataUpdates?.subscription,
    languages,
    undefined,
    warmTables,
    reloadPage,
    registerPageFilters,
    loadConsole,
  );
  const app = <RouterProvider router={router} />;
  render(db ? <DuckDbProvider db={db}>{app}</DuckDbProvider> : app);
  return router;
}

describe("buildPageRouter", () => {
  it("renders the manifest page matched to the index route", async () => {
    renderRouter(pages, "/");

    expect(await screen.findByText(/home body/)).toBeInTheDocument();
    expect(document.title).toBe("Home");
  });

  it("hands the mounted page filters to the dev registration and disposes them on unmount", async () => {
    const registered: Filters[] = [];
    let disposed = 0;
    renderRouter(
      pages,
      "/",
      navTree,
      site,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (filters) => {
        registered.push(filters);
        return () => {
          disposed += 1;
        };
      },
    );

    await screen.findByText(/home body/);
    await waitFor(() => expect(registered).toHaveLength(1));
    cleanup();
    expect(disposed).toBe(1);
  });

  it("renders the manifest page matched to a nested route", async () => {
    renderRouter(pages, "/nested");

    expect(await screen.findByText("nested body")).toBeInTheDocument();
    expect(document.title).toBe("Nested");
  });

  it("navigates client-side when a page's internal link is clicked", async () => {
    const router = renderRouter(pages, "/");

    fireEvent.click(await screen.findByRole("link", { name: "go nested" }));

    expect(await screen.findByText("nested body")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/nested/");
  });

  it("renders the not-found page for a path no manifest entry matches", async () => {
    renderRouter(pages, "/no-such-page");

    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Page not found");
  });

  it("uses the configured site title for an untitled page", async () => {
    const withUntitled = [
      pageEntry("/untitled", async () => textPage("body", null)),
    ];
    renderRouter(withUntitled, "/untitled");

    expect(await screen.findByText("body")).toBeInTheDocument();
    expect(document.title).toBe("ACME Site");
  });

  it("renders the sidebar nav from the tree passed to the router", async () => {
    renderRouter(pages, "/");

    const nav = await screen.findByRole("navigation", {
      name: "Site navigation",
    });
    expect(nav).toHaveTextContent("Nested");
    // The header breadcrumbs also render a "Home" link — scope to the
    // sidebar landmark so the assertion names the nav tree's link.
    within(nav).getByRole("link", { name: "Home" });
  });

  it("drops the chrome a page's manifest entry turns off when that page shows, not while it loads", async () => {
    let loadEmbed: (mod: PageModule) => void = () => {};
    const embed: LoadablePageEntry = {
      ...pageEntry("/embed", () => new Promise((done) => (loadEmbed = done))),
      sidebar: false,
      header: false,
    };
    const router = renderRouter([...pages, embed], "/");
    await screen.findByText(/home body/);

    await act(async () => void router.navigate({ to: "/embed" }));
    const shownWhileLoading = screen.queryByText(/home body/);
    const chromeWhileLoading = document.querySelectorAll("aside, header");
    await act(async () => loadEmbed(textPage("embed body", "Embed")));

    // The home page stays on screen while the embed loads, so its chrome
    // stays with it: dropping it early would strip the page still shown.
    expect(shownWhileLoading).not.toBeNull();
    expect(chromeWhileLoading).toHaveLength(2);
    expect(await screen.findByText("embed body")).toBeInTheDocument();
    expect(document.querySelectorAll("aside, header")).toHaveLength(0);
  });

  it("registers only the resolved tables a compiled page's blocks name", async () => {
    const db = new FakeDuckDb();
    const sqlPage: CompiledPageModule = {
      default: () => <p>sql page</p>,
      frontmatter: {},
      title: "Sql",
      sqlBlocks: [{ name: "q", sql: "select * from shared" }],
      sqlTables: { local: "data/local.csv" },
      resolvedSqlTables: { shared: "data/shared.parquet" },
      layout: {},
      brandCss: "",
    };
    renderRouter(
      [pageEntry("/sql", async () => sqlPage)],
      "/sql",
      navTree,
      {
        ...site,
        sqlTables: {
          shared: "data/shared.parquet",
          unused: "data/unused.csv",
        },
      },
      db,
    );

    await waitFor(() => expect(db.queries.length).toBeGreaterThan(0));
    expect(db.registered).toEqual([
      { name: "shared", source: "data/shared.parquet" },
    ]);
  });

  it("registers no tables for a prose page the compiler resolved to none", async () => {
    const db = new FakeDuckDb();
    const prosePage: CompiledPageModule = {
      ...textPage("prose body", "Prose"),
      resolvedSqlTables: {},
    };
    renderRouter(
      [pageEntry("/prose", async () => prosePage)],
      "/prose",
      navTree,
      { ...site, sqlTables: { shared: "data/shared.parquet" } },
      db,
    );

    await screen.findByText("prose body");
    expect(db.registered).toEqual([]);
    expect(db.queries).toEqual([]);
  });

  it.each([
    ["inherits the config's full width", {}, false],
    [
      "keeps its own article width over the config's full",
      { page_width: "article" as const },
      true,
    ],
  ])("a page that %s", async (_case, layout, capped) => {
    // Arrange
    const widthPage: CompiledPageModule = {
      ...textPage("width body", "Width"),
      layout,
    };

    // Act
    renderRouter(
      [pageEntry("/width", async () => widthPage)],
      "/width",
      navTree,
      { ...site, layout: { ...site.layout, page_width: "full" } },
    );

    // Assert
    const main = await screen.findByRole("main");
    expect(main.classList.contains("max-w-4xl")).toBe(capped);
  });

  it.each([
    ["inherits the config's cards", {}, true],
    ["turns off the config's cards", { cards: false }, false],
  ])("a page that %s", async (_case, layout, carded) => {
    // Arrange
    const cardsPage: CompiledPageModule = {
      ...textPage("cards body", "Cards"),
      layout,
    };

    // Act
    renderRouter(
      [pageEntry("/cards", async () => cardsPage)],
      "/cards",
      navTree,
      { ...site, layout: { ...site.layout, cards: true } },
    );

    // Assert
    await screen.findByText("cards body");
    expect(document.querySelector("[data-cards]") !== null).toBe(carded);
  });

  function renderTocPage(layout: PageLayout, siteLayout: Partial<PageLayout>) {
    const tocPage: CompiledPageModule = {
      ...textPage("toc body", "Toc"),
      default: () => (
        <>
          <h2>Section A</h2>
          <h2>Section B</h2>
        </>
      ),
      layout,
    };
    renderRouter([pageEntry("/toc", async () => tocPage)], "/toc", navTree, {
      ...site,
      layout: { ...site.layout, ...siteLayout },
    });
  }

  it.each([
    ["inherits the config's hidden table of contents", {}, false],
    ["brings back the table of contents", { table_of_contents: true }, true],
  ])("a page that %s", async (_case, layout, shown) => {
    // Arrange + Act
    renderTocPage(layout, { table_of_contents: false });

    // Assert
    await screen.findByText("Section A");
    expect(
      screen.queryByRole("navigation", { name: "On this page" }) !== null,
    ).toBe(shown);
  });

  it.each([
    ["inherits the config's table of contents label", {}, "Contents"],
    [
      "names its own table of contents",
      { table_of_contents_label: "Summary" },
      "Summary",
    ],
  ])("a page that %s", async (_case, layout, label) => {
    // Arrange + Act
    renderTocPage(layout, { table_of_contents_label: "Contents" });

    // Assert
    await screen.findByRole("navigation", { name: label });
  });

  it("re-registers a page's sql tables when the data channel reports a source change", async () => {
    // Arrange
    const db = new FakeDuckDb();
    const dataUpdates = new FakeDataUpdates();
    const sqlPage: CompiledPageModule = {
      default: () => <p>sql page</p>,
      frontmatter: {},
      title: "Sql",
      sqlBlocks: [{ name: "q", sql: "select * from local" }],
      sqlTables: { local: "data/local.csv" },
      layout: {},
      brandCss: "",
    };
    renderRouter(
      [pageEntry("/sql", async () => sqlPage)],
      "/sql",
      navTree,
      site,
      db,
      undefined,
      dataUpdates,
    );
    await waitFor(() => expect(db.queries).toHaveLength(1));

    // Act
    act(() => dataUpdates.emit({ path: "data/local.csv", version: 2 }));

    // Assert
    await waitFor(() => expect(db.queries).toHaveLength(2));
    expect(db.registered).toHaveLength(1);
    expect(db.refreshed).toHaveLength(1);
  });

  it("renders an in-page error when a page module fails to load", async () => {
    const broken = [
      pageEntry("/", async () => textPage("home body", "Home")),
      pageEntry("/broken", async () => {
        throw new Error("page load exploded");
      }),
    ];
    renderRouter(broken, "/broken");

    expect(await screen.findByText("page load exploded")).toBeInTheDocument();
    expect(document.title).toBe("Error");
  });

  describe("route chunk recovery", () => {
    beforeEach(() => {
      window.sessionStorage.clear();
    });

    it("reloads once on a first chunk failure and shows the error face on the next", async () => {
      // Arrange
      const reload = vi.fn();
      const failing = [
        pageEntry("/weekly-review", async () => {
          throw chunkLoadError();
        }),
      ];

      // Act — first load, before the reload
      renderRouter(
        failing,
        "/weekly-review",
        navTree,
        site,
        undefined,
        undefined,
        undefined,
        undefined,
        reload,
      );

      // Assert — reload requested, no error face flash
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(
        screen.queryByRole("heading", { name: "This page failed to render" }),
      ).toBeNull();

      // Act — the browser reloads into the same route with the marker intact
      cleanup();
      renderRouter(
        failing,
        "/weekly-review",
        navTree,
        site,
        undefined,
        undefined,
        undefined,
        undefined,
        reload,
      );

      // Assert — persistent failure shows the error face with no second reload
      expect(
        await screen.findByRole("heading", {
          name: "This page failed to render",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Failed to fetch dynamically imported module/),
      ).toBeInTheDocument();
      expect(reload).toHaveBeenCalledTimes(1);
      expect(document.title).toBe("Error");
    });

    it("clears the guard after a successful route load so a later failure reloads again", async () => {
      // Arrange
      const reload = vi.fn();
      let shouldFail = true;
      const load = async () => {
        if (shouldFail) throw chunkLoadError();
        return textPage("weekly body", "Weekly");
      };
      const entries = [pageEntry("/weekly-review", load)];

      // Act — first failure reloads
      renderRouter(
        entries,
        "/weekly-review",
        navTree,
        site,
        undefined,
        undefined,
        undefined,
        undefined,
        reload,
      );
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      cleanup();

      // Act — the reload succeeds and clears the marker
      shouldFail = false;
      renderRouter(entries, "/weekly-review", navTree, site);
      expect(await screen.findByText("weekly body")).toBeInTheDocument();
      cleanup();

      // Assert — a later chunk failure reloads once again
      shouldFail = true;
      renderRouter(
        entries,
        "/weekly-review",
        navTree,
        site,
        undefined,
        undefined,
        undefined,
        undefined,
        reload,
      );
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    });

    it("does not reload for a non-chunk loader error", async () => {
      // Arrange
      const reload = vi.fn();

      // Act
      renderRouter(
        [
          pageEntry("/broken", async () => {
            throw new Error("page load exploded");
          }),
        ],
        "/broken",
        navTree,
        site,
        undefined,
        undefined,
        undefined,
        undefined,
        reload,
      );

      // Assert
      expect(await screen.findByText("page load exploded")).toBeInTheDocument();
      expect(reload).not.toHaveBeenCalled();
    });

    it("does not reload when a page component throws during render", async () => {
      // Arrange
      const reload = vi.fn();
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const crashing: PageModule = {
        ...textPage("", "Crashing"),
        default: () => {
          throw new Error("render exploded");
        },
      };

      // Act
      renderRouter(
        [pageEntry("/crashing", async () => crashing)],
        "/crashing",
        navTree,
        site,
        undefined,
        undefined,
        undefined,
        undefined,
        reload,
      );

      // Assert
      expect(await screen.findByText("render exploded")).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "This page failed to render" }),
      ).toBeInTheDocument();
      expect(reload).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });
  });

  it("renders a page that failed to compile as its compile error", async () => {
    // Arrange / Act
    renderRouter(
      [pageEntry("/", async () => failedPage("Unexpected `<`"))],
      "/",
    );

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This page failed to compile");
    expect(alert).toHaveTextContent("pages/index.md:7:1");
    expect(alert).toHaveTextContent("Unexpected `<`");
    expect(document.title).toBe("Error");
  });

  it("re-renders a hot-swapped page module in place when the router is invalidated", async () => {
    let current = textPage("old body", "Old");
    const router = renderRouter(
      [pageEntry("/", async () => current)],
      "/?region=West",
    );
    await screen.findByText("old body");

    current = textPage("new body", "New");
    await router.invalidate();

    expect(await screen.findByText("new body")).toBeInTheDocument();
    expect(screen.queryByText("old body")).not.toBeInTheDocument();
    expect(router.state.location.searchStr).toBe("?region=West");
  });

  it("applies a page's brand while it is shown and drops it on leaving, both ways", async () => {
    // One module per page, as `import()` hands back on every load.
    const home = primaryPage("home", "");
    const branded = primaryPage("branded", primaryRule("#154886"));
    const router = renderRouter(
      [
        pageEntry("/", async () => home),
        pageEntry("/branded", async () => branded),
      ],
      "/",
    );
    await screen.findByText("home primary #1c1917");

    router.history.push("/branded");
    expect(
      await screen.findByText("branded primary #154886"),
    ).toBeInTheDocument();

    router.history.push("/");
    expect(await screen.findByText("home primary #1c1917")).toBeInTheDocument();
  });

  it("re-renders a hot-swapped page with its edited brand", async () => {
    let current = primaryPage("page", primaryRule("#154886"));
    const router = renderRouter([pageEntry("/", async () => current)], "/");
    await screen.findByText("page primary #154886");

    current = primaryPage("page", primaryRule("#1e40af"));
    await router.invalidate();

    expect(await screen.findByText("page primary #1e40af")).toBeInTheDocument();
  });

  it("keeps the scroll position when a filter write replaces only the search params", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo");
    const router = renderRouter(pages, "/");
    await screen.findByText(/home body/);
    scrollTo.mockClear();

    // What `browserFilterUrlPort.write` issues — the history wrapper
    // reports it as a REPLACE navigation, which must not scroll.
    router.history.replace("/?large_orders=true");

    await waitFor(() =>
      expect(router.state.location.href).toContain("large_orders=true"),
    );
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls to the top when a navigation changes the page", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo");
    const router = renderRouter(pages, "/");
    await screen.findByText(/home body/);
    scrollTo.mockClear();

    router.history.push("/nested");

    await screen.findByText("nested body");
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ top: 0, left: 0 }),
    );
  });
});

describe("buildPageRouter edit mode", () => {
  const editorPort = () => new FakePageSourcePort({ source: "# Home\n" });

  it.each(["/?edit", "/?edit=true"])(
    "opens %s in the split-pane editor beside the live page",
    async (path) => {
      // Arrange / Act
      renderRouter(pages, path, navTree, site, undefined, editorPort());

      // Assert
      // The editor is a lazy chunk: its import alone outlasts findBy's 1s
      // default on a loaded host.
      await screen.findByRole(
        "textbox",
        { name: "Page source" },
        { timeout: 4000 },
      );
      expect(mountedView("Page source").state.doc.toString()).toBe("# Home\n");
      expect(
        screen.getByRole("region", { name: "Live preview" }),
      ).toHaveTextContent("home body");
    },
  );

  it.each([
    ["no page-source port (a production build)", "/?edit", undefined],
    ["edit=false", "/?edit=false", editorPort()],
  ])("renders the plain page with %s", async (_case, path, port) => {
    // Arrange / Act
    renderRouter(pages, path, navTree, site, undefined, port);

    // Assert
    expect(await screen.findByText(/home body/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Live preview" })).toBeNull();
  });

  it("keeps the editor beside a compile error and renders the page again once it compiles", async () => {
    // Arrange
    let current: PageModule = failedPage("Unexpected `<`");
    const router = renderRouter(
      [pageEntry("/", async () => current)],
      "/?edit=true",
      navTree,
      site,
      undefined,
      editorPort(),
    );
    await screen.findByRole("textbox", { name: "Page source" });
    const viewBefore = mountedView("Page source");
    const preview = screen.getByRole("region", { name: "Live preview" });
    expect(within(preview).getByRole("alert")).toHaveTextContent(
      "Unexpected `<`",
    );

    // Act
    current = textPage("fixed body", "Fixed");
    await router.invalidate();

    // Assert
    expect(await within(preview).findByText("fixed body")).toBeInTheDocument();
    expect(within(preview).queryByRole("alert")).toBeNull();
    expect(mountedView("Page source")).toBe(viewBefore);
  });

  it("keeps the editor's view when the hot-swapped page re-renders", async () => {
    // Arrange
    let current = textPage("old body", "Old");
    const router = renderRouter(
      [pageEntry("/", async () => current)],
      "/?region=West&edit=true",
      navTree,
      site,
      undefined,
      editorPort(),
    );
    await screen.findByRole("textbox", { name: "Page source" });
    const viewBefore = mountedView("Page source");

    // Act
    current = textPage("new body", "New");
    await router.invalidate();

    // Assert
    expect(await screen.findByText("new body")).toBeInTheDocument();
    expect(mountedView("Page source")).toBe(viewBefore);
    expect(router.state.location.searchStr).toBe("?region=West&edit=true");
  });

  it("offers the Edit link on a page's route", async () => {
    // Arrange / Act
    renderRouter(pages, "/nested", navTree, site, undefined, editorPort());

    // Assert
    expect(await screen.findByText("nested body")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit" })).toBeInTheDocument();
  });

  it("offers no Edit link on the console route, which has no source", async () => {
    // Arrange / Act
    renderRouter(
      pages,
      "/__biac/console/",
      navTree,
      site,
      undefined,
      editorPort(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      async () => () => <p>console body</p>,
    );

    // Assert
    expect(await screen.findByText("console body")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
  });
});

describe("buildPageRouter query console", () => {
  const consoleBody: ComponentType<ConsolePageProps> = ({ tables }) => (
    <p>console body {tables.join(",")}</p>
  );
  const loadConsole = async () => consoleBody;

  it("renders the console at its route when the dev server passes one", async () => {
    // Arrange / Act
    renderRouter(
      pages,
      "/__biac/console/",
      navTree,
      site,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      loadConsole,
    );

    // Assert
    expect(await screen.findByText(/console body/)).toBeInTheDocument();
  });

  it("renders the not-found page at that route in a build, which passes none", async () => {
    // Arrange / Act
    renderRouter(pages, "/__biac/console/");

    // Assert
    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
  });

  it("hands the console every table the project and its pages declare", async () => {
    // Arrange
    const ordersPage: LoadablePageEntry = {
      ...pageEntry("/orders", async () => textPage("o", "O")),
      sqlTables: { orders: "data/orders.parquet" },
    };

    // Act
    renderRouter(
      [...pages, ordersPage],
      "/__biac/console/",
      navTree,
      { ...site, sqlTables: { shared: "data/shared.parquet" } },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      loadConsole,
    );

    // Assert
    expect(
      await screen.findByText("console body orders,shared"),
    ).toBeInTheDocument();
  });

  it("skips warming DuckDB for a snapshot-complete page", async () => {
    const events: string[] = [];
    const snapshotPage: LoadablePageEntry = {
      ...pageEntry("/orders", async () => {
        events.push("load");
        return textPage("o", "O");
      }),
      sqlTables: { orders: "data/orders.csv" },
      querySnapshots: true,
    };

    renderRouter(
      [snapshotPage],
      "/orders",
      navTree,
      site,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (tables) => events.push(`warm ${Object.keys(tables).sort().join(",")}`),
    );

    await screen.findByText("o");
    expect(events).toEqual(["load"]);
  });

  it("registers those tables before the console's module loads", async () => {
    // Arrange
    const events: string[] = [];
    const ordersPage: LoadablePageEntry = {
      ...pageEntry("/orders", async () => textPage("o", "O")),
      sqlTables: { orders: "data/orders.parquet" },
    };

    // Act
    renderRouter(
      [ordersPage],
      "/__biac/console/",
      navTree,
      site,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (tables) => events.push(`warm ${Object.keys(tables).sort().join(",")}`),
      async () => {
        events.push("load");
        return consoleBody;
      },
    );

    // Assert
    await screen.findByText(/console body/);
    expect(events).toEqual(["warm orders", "load"]);
  });
});

describe("buildPageRouter under a configured base path", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("strips the baked base path when matching routes", async () => {
    vi.stubEnv("BASE_URL", "/bi-as-code/");
    renderRouter(pages, "/bi-as-code/nested");

    expect(await screen.findByText("nested body")).toBeInTheDocument();
    expect(document.title).toBe("Nested");
  });

  it("prepends the baked base path to link hrefs", async () => {
    vi.stubEnv("BASE_URL", "/bi-as-code/");
    renderRouter(pages, "/bi-as-code/");
    await screen.findByText(/home body/);

    expect(screen.getByRole("link", { name: "go nested" })).toHaveAttribute(
      "href",
      "/bi-as-code/nested/",
    );
  });
});

describe("buildPageRouter page URLs", () => {
  it("links a page at its route's directory URL", async () => {
    // Arrange / Act
    renderRouter(pages, "/");
    await screen.findByText(/home body/);

    // Assert
    expect(screen.getByRole("link", { name: "go nested" })).toHaveAttribute(
      "href",
      "/nested/",
    );
  });

  it("keeps the trailing slash of a filtered page URL it was loaded at", async () => {
    // Arrange / Act
    const router = renderRouter(pages, "/nested/?region=West");
    await screen.findByText("nested body");

    // Assert
    expect(router.state.location.href).toBe("/nested/?region=West");
  });

  it("shows the chrome a page's manifest entry sets at its directory URL", async () => {
    // Arrange
    const embed = pageEntry("/embed", async () => textPage("e", "E"));
    const entries = [...pages, { ...embed, sidebar: false, header: false }];

    // Act
    renderRouter(entries, "/embed/");
    await screen.findByText("e");

    // Assert
    expect(document.querySelectorAll("aside, header")).toHaveLength(0);
  });
});

describe("buildPageRouter languages", () => {
  const languagePage: CompiledPageModule = {
    ...textPage("", "Home"),
    default: ({ language }) => <p>page in {language}</p>,
  };
  const languageEntries = [pageEntry("/", async () => languagePage)];

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = "en";
  });

  it("renders the page in the URL's language and declares it on <html lang>", async () => {
    // Arrange / Act
    renderRouter(
      languageEntries,
      "/?lang=fr",
      navTree,
      site,
      undefined,
      undefined,
      undefined,
      fixedLanguages(["en", "fr"]),
    );

    // Assert
    expect(await screen.findByText("page in fr")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Language" })).toBeVisible();
    expect(document.documentElement.lang).toBe("fr");
  });

  it("shows no language menu when the project declares none", async () => {
    // Arrange / Act
    renderRouter(languageEntries, "/?lang=fr");

    // Assert
    expect(await screen.findByText("page in")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Language" })).toBeNull();
  });
});

describe("buildPageRouter WebMCP navigation tools", () => {
  afterEach(() => {
    cleanup();
    uninstallWebMcpContext();
  });

  it("registers the router's navigation tools, navigates like a sidebar link and disposes on unmount", async () => {
    // Arrange
    const context = new FakeWebMcpContext();
    installWebMcpContext(context);
    let reloads = 0;
    const router = renderRouter(
      pages,
      "/",
      navTree,
      site,
      undefined,
      undefined,
      undefined,
      undefined,
      () => {
        reloads += 1;
      },
    );
    await screen.findByText(/home body/);
    await waitFor(() => expect(context.registrations).toHaveLength(12));
    expect(context.registrations.map((entry) => entry.tool.name)).toEqual(
      expect.arrayContaining([
        "list_pages",
        "open_page",
        "reload_page",
        "list_filters",
        "set_filter",
        "clear_filter",
        "reset_filters",
        "list_tables",
        "sort_table",
        "paginate_table",
        "read_chrome",
        "set_theme",
      ]),
    );
    const tool = (name: string): WebMcpTool => {
      const registration = context.registrations.find(
        (entry) => entry.tool.name === name,
      );
      if (registration === undefined) throw new Error(`missing ${name}`);
      return registration.tool;
    };

    // Act / Assert
    expect(await tool("list_pages").execute({})).toEqual({
      pages: [
        { route: "/", title: "Home" },
        { route: "/nested", title: "Nested" },
      ],
    });
    expect(await tool("open_page").execute({ route: "nested" })).toEqual({
      route: "/nested",
    });
    await screen.findByText("nested body");
    expect(router.state.location.pathname).toBe("/nested/");
    const navigationNames = ["list_pages", "open_page", "reload_page"];
    expect(
      context.registrations.filter((entry) =>
        navigationNames.includes(entry.tool.name),
      ),
    ).toHaveLength(3);
    expect(await tool("reload_page").execute({})).toEqual({ route: "/nested" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloads).toBe(1);

    cleanup();
    expect(
      context.registrations.every((entry) => entry.signal?.aborted === true),
    ).toBe(true);
  });
});
