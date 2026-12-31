import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { PageLanguageProvider } from "../chrome/page-language";
import type { DuckDbService } from "../data/data-service";
import { FakeDuckDb } from "../data/fake-duckdb";
import type { Row } from "../data/types";
import { DuckDbProvider } from "../data/runtime";
import { usePageFilters } from "../filters/page-filters-context";
import { usePageFilter } from "../filters/use-page-filter";
import { loadChartFeatures } from "../widgets/charts/chart-registration";
import { loadChartFamily } from "./chart-family-loader";
import { MarkdownPage } from "./markdown-page";
import { compiledPage } from "./page-module.fixture";
import { useQueryResults } from "./query-registry";
import type { CompiledPageModule } from "./types";

// The chart widgets the component map binds are lazy (`lazyChart`): echarts,
// every option builder and the SVG renderer arrive through dynamic imports,
// measured at 8.9 s on a loaded host. Paying those loads with the file keeps
// them out of a test's 5 s budget, where a slow import (not the binding) would
// fail the assertion.
await Promise.all([loadChartFamily(), loadChartFeatures(["svg"])]);

function renderPage(
  page: CompiledPageModule,
  siteTitle = "biac",
  db?: DuckDbService,
  initialUrl = "/",
  language?: string,
) {
  const rootRoute = createRootRoute({
    component: () => (
      <PageLanguageProvider language={language}>
        <MarkdownPage page={page} siteTitle={siteTitle} />
      </PageLanguageProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: [initialUrl] }),
  });
  const app = <RouterProvider router={router} />;
  render(db ? <DuckDbProvider db={db}>{app}</DuckDbProvider> : app);
  return router;
}

/**
 * Renders a page whose single `q` fence yields `rows`, with the MDX `default`
 * component built from the page's own `components` map — the arrangement the
 * "through the component map" tests share.
 */
function renderWidgetPage(
  build: CompiledPageModule["default"],
  rows: Row[] = [{ region: "West", orders: 140 }],
): void {
  const db = new FakeDuckDb();
  db.rows = rows;
  renderPage(
    compiledPage({
      sqlBlocks: [{ name: "q", sql: "select * from orders" }],
      default: build,
    }),
    "biac",
    db,
  );
}

/**
 * Renders `first` inside a router and returns a swap that replaces the page
 * module in place — what the router does when a page module hot-swaps.
 */
function renderSwappablePage(first: CompiledPageModule, db: DuckDbService) {
  const handle: { swap?: (next: CompiledPageModule) => void } = {};
  function SwappablePage() {
    const [current, setCurrent] = useState(first);
    handle.swap = setCurrent;
    return <MarkdownPage page={current} siteTitle="biac" />;
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: SwappablePage }),
    history: createMemoryHistory(),
  });
  render(
    <DuckDbProvider db={db}>
      <RouterProvider router={router} />
    </DuckDbProvider>,
  );
  return (next: CompiledPageModule) => act(() => handle.swap?.(next));
}

function twoSections() {
  return (
    <>
      <h2>Section A</h2>
      <h2>Section B</h2>
    </>
  );
}

/** A page whose toggle-like input seeds `initialValue` and whose fence reads it. */
function seededTogglePage(): CompiledPageModule {
  return compiledPage({
    sqlBlocks: [{ name: "q", sql: "select {{params.females_only}}" }],
    default: function Probe() {
      usePageFilter<boolean>("females_only", {
        column: false,
        deserialize: (raw) => raw === "true",
        initialValue: true,
      });
      const status = useQueryResults().q?.status ?? "none";
      return <p data-testid="status">{status}</p>;
    },
  });
}

describe("MarkdownPage", () => {
  it("renders the page module's content inside a main landmark", async () => {
    renderPage(
      compiledPage({
        default: () => <p>rendered markdown</p>,
      }),
    );

    const main = await screen.findByRole("main");
    expect(main).toHaveTextContent("rendered markdown");
  });

  it("hands the mdx component map to the page so links render", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          // components arrives via props; a missing map falls back to the
          // intrinsic element, so the rendered anchor proves the prop was
          // passed only through its href handling — the routes test covers
          // the internal-link path end to end.
          const Anchor = components?.a ?? "a";
          return <Anchor href="https://example.com">external</Anchor>;
        },
      }),
    );

    expect(
      await screen.findByRole("link", { name: "external" }),
    ).toHaveAttribute("href", "https://example.com");
  });

  it("hands the mdx component map to the page so images follow the base", async () => {
    vi.stubEnv("BASE_URL", "/sales/");
    renderPage(
      compiledPage({
        default: ({ components }) => {
          const Image = components?.img ?? "img";
          return <Image src="/data/editor.png" alt="The editor" />;
        },
      }),
    );

    expect(
      await screen.findByRole("img", { name: "The editor" }),
    ).toHaveAttribute("src", "/sales/data/editor.png");
    vi.unstubAllEnvs();
  });

  it("renders fenced code through the pre component in the map", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          const Pre = components?.pre ?? "pre";
          return (
            <Pre>
              <code className="language-sql">select 1</code>
            </Pre>
          );
        },
      }),
    );

    // The map's `pre` is the component the page's fences reach; the
    // compile step owns the tokens, so here the surface is what is checked.
    await waitFor(() => {
      expect(document.querySelector("pre")).toHaveClass("overflow-x-auto");
    });
    expect(document.querySelector("pre")).toHaveTextContent("select 1");
  });

  it("styles markdown headings and paragraphs through the map", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          // A missing map entry falls back to the intrinsic, unstyled tag.
          const H2 = components?.h2 ?? "h2";
          const P = components?.p ?? "p";
          return (
            <>
              <H2>Orders</H2>
              <P>Order volume.</P>
            </>
          );
        },
      }),
    );

    const heading = await screen.findByRole("heading", { level: 2 });
    expect(heading.className).not.toBe("");
    expect(screen.getByText("Order volume.").className).not.toBe("");
  });

  it("pads and rules markdown tables through the map", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          const TableTag = components?.table ?? "table";
          const Th = components?.th ?? "th";
          const Td = components?.td ?? "td";
          return (
            <TableTag>
              <thead>
                <tr>
                  <Th>Channel</Th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <Td>Direct</Td>
                </tr>
              </tbody>
            </TableTag>
          );
        },
      }),
    );

    expect((await screen.findByRole("table")).className).not.toBe("");
    expect(screen.getByRole("columnheader").className).not.toBe("");
    expect(screen.getByRole("cell").className).not.toBe("");
  });

  it("sets document.title to the page title", async () => {
    renderPage(compiledPage({ title: "Quarterly results" }));

    await screen.findByRole("main");
    expect(document.title).toBe("Quarterly results");
  });

  it("falls back to the site title when the page has no title", async () => {
    renderPage(compiledPage({ title: null }), "ACME Analytics");

    await screen.findByRole("main");
    expect(document.title).toBe("ACME Analytics");
  });

  it("renders an on-this-page toc for the page's h2/h3 headings", async () => {
    renderPage(
      compiledPage({
        default: () => (
          <>
            <h1>Title</h1>
            <h2>Section A</h2>
            <h2>Section B</h2>
          </>
        ),
      }),
    );

    await screen.findByRole("navigation", { name: "On this page" });
    expect(screen.getByRole("link", { name: "Section A" })).toHaveAttribute(
      "href",
      "#section-a",
    );
    expect(screen.getByRole("link", { name: "Section B" })).toHaveAttribute(
      "href",
      "#section-b",
    );
  });

  it("runs a page's named sql blocks through the query registry", async () => {
    const db = new FakeDuckDb();
    renderPage(
      compiledPage({
        sqlBlocks: [{ name: "orders", sql: "select * from orders" }],
        default: function Probe() {
          const results = useQueryResults();
          return <p data-testid="status">{results.orders?.status ?? "none"}</p>;
        },
      }),
      "biac",
      db,
    );

    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("success"),
    );
    expect(db.queries.map((q) => q.sql)).toEqual(["select * from orders"]);
  });

  it("binds a fence's {{$translations.*}} from the page's first declared language", async () => {
    const db = new FakeDuckDb();
    const languagesAsked: (string | undefined)[] = [];
    renderPage(
      compiledPage({
        sqlBlocks: [{ name: "q", sql: "select {{$translations.west}}" }],
        translationsFor: (language) => {
          languagesAsked.push(language);
          return { west: "l'Ouest" };
        },
        default: function Probe() {
          const results = useQueryResults();
          return <p data-testid="status">{results.q?.status ?? "none"}</p>;
        },
      }),
      "biac",
      db,
    );

    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("success"),
    );
    expect(db.queries).toEqual([{ sql: "select ?", params: ["l'Ouest"] }]);
    expect(new Set(languagesAsked)).toEqual(new Set([undefined]));
  });

  it("renders text and binds fences in the shell's chosen language", async () => {
    // Arrange
    const db = new FakeDuckDb();
    const translations = { en: { west: "West" }, fr: { west: "l'Ouest" } };
    const translationsFor = (language: string | undefined) =>
      language === "fr" ? translations.fr : translations.en;

    // Act
    renderPage(
      compiledPage({
        sqlBlocks: [{ name: "q", sql: "select {{$translations.west}}" }],
        translationsFor,
        default: function Probe({ language }) {
          const results = useQueryResults();
          return (
            <p data-testid="status">
              {language} {results.q?.status ?? "none"}
            </p>
          );
        },
      }),
      "biac",
      db,
      "/",
      "fr",
    );

    // Assert
    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("fr success"),
    );
    expect(db.queries).toEqual([{ sql: "select ?", params: ["l'Ouest"] }]);
  });

  it("binds an input's initialValue to {{params.id}} before the reader acts", async () => {
    // Arrange
    const db = new FakeDuckDb();

    // Act
    const router = renderPage(seededTogglePage(), "biac", db);

    // Assert
    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("success"),
    );
    expect(db.queries).toEqual([{ sql: "select ?", params: [true] }]);
    expect(router.state.location.search).toEqual({});
  });

  it("lets a URL param win over an input's held value", async () => {
    // Arrange
    const db = new FakeDuckDb();

    // Act
    renderPage(seededTogglePage(), "biac", db, "/?females_only=false");

    // Assert
    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("success"),
    );
    expect(db.queries).toEqual([{ sql: "select ?", params: [false] }]);
  });

  it("hides the editor's edit flag from a fence's params and does not re-run it when the flag goes", async () => {
    // Arrange
    const db = new FakeDuckDb();
    const router = renderPage(
      compiledPage({
        sqlBlocks: [
          {
            name: "leak",
            sql: "select {{params.edit}} as leaked, {{params.region}} as region",
          },
        ],
        default: function Probe() {
          const status = useQueryResults().leak?.status ?? "none";
          return <p data-testid="status">{status}</p>;
        },
      }),
      "biac",
      db,
      "/?edit=true&region=West",
    );
    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("success"),
    );

    // Act
    await act(() => router.history.push("/?region=West"));

    // Assert
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ region: "West" }),
    );
    expect(db.queries).toEqual([
      { sql: "select ? as leaked, ? as region", params: [null, "West"] },
    ]);
  });

  it("gives a hot-swapped page a fresh filter scope and keeps unchanged query results", async () => {
    const db = new FakeDuckDb();
    const scopes = new Set<unknown>();
    const version = (label: string) =>
      compiledPage({
        sqlBlocks: [{ name: "orders", sql: "select * from orders" }],
        default: function Probe() {
          scopes.add(usePageFilters());
          const status = useQueryResults().orders?.status ?? "none";
          return <p data-testid="status">{`${label} ${status}`}</p>;
        },
      });
    const swap = renderSwappablePage(version("v1"), db);
    await waitFor(() =>
      expect(screen.getByTestId("status")).toHaveTextContent("v1 success"),
    );

    await swap(version("v2"));

    expect(screen.getByTestId("status")).toHaveTextContent("v2 success");
    expect(scopes.size).toBe(2);
    expect(db.queries.map((q) => q.sql)).toEqual(["select * from orders"]);
  });

  it("renders a named sql fence's result table through the pre map", async () => {
    renderWidgetPage(
      ({ components }) => {
        const Pre = components?.pre ?? "pre";
        return (
          <Pre>
            <code className="language-sql" {...{ meta: "q", display: "" }}>
              select * from orders
            </code>
          </Pre>
        );
      },
      [{ n: 1 }],
    );

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "1" })).toBeInTheDocument();
  });

  it("renders a Table widget through the component map, bound by name", async () => {
    renderWidgetPage(({ components }) => {
      const TableWidget = components?.Table;
      return TableWidget ? <TableWidget data="q" /> : <p>Table missing</p>;
    });

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "West" })).toBeInTheDocument();
  });

  it("renders the value widgets through the component map, bound by name", async () => {
    renderWidgetPage(
      ({ components }) => {
        const ValueWidget = components?.Value;
        const DeltaWidget = components?.Delta;
        const SparklineWidget = components?.Sparkline;
        return ValueWidget && DeltaWidget && SparklineWidget ? (
          <>
            <ValueWidget data="q" column="revenue" fmt="usd" />
            <DeltaWidget data="q" column="wow_pct" fmt="pct1" />
            <SparklineWidget data="q" y="revenue" />
          </>
        ) : (
          <p>widget missing</p>
        );
      },
      [{ revenue: 1234567, wow_pct: 0.052 }],
    );

    expect(await screen.findByText("$1.2M")).toBeInTheDocument();
    expect(screen.getByText("+5.2%")).toBeInTheDocument();
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("renders chart widgets through the component map, bound by name", async () => {
    // The ready mark lands on echarts' `finished` — the end of the entry
    // animation — and this file's budget is vitest's 5 s. The app lays a page
    // out for paper without that animation (`chartOptionForPaper` reads
    // `data-printing` on the root), so the binding is asserted in that real
    // state and the mark lands on the first painted frame.
    document.documentElement.dataset.printing = "";
    try {
      renderWidgetPage(({ components }) => {
        const BarChartWidget = components?.BarChart;
        const LineChartWidget = components?.LineChart;
        const AreaChartWidget = components?.AreaChart;
        return BarChartWidget && LineChartWidget && AreaChartWidget ? (
          <>
            {/* jsdom has no canvas — the tags render through the svg seam. */}
            <BarChartWidget data="q" x="region" y="orders" renderer="svg" />
            <LineChartWidget data="q" x="region" y="orders" renderer="svg" />
            <AreaChartWidget data="q" x="region" y="orders" renderer="svg" />
          </>
        ) : (
          <p>widget missing</p>
        );
      });

      await waitFor(() =>
        expect(document.querySelectorAll("[data-echarts-ready]")).toHaveLength(
          3,
        ),
      );
    } finally {
      delete document.documentElement.dataset.printing;
    }
  });

  it("renders the markdown widgets through the component map", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          const CalloutWidget = components?.Callout;
          const NoteWidget = components?.Note;
          const LineBreakWidget = components?.LineBreak;
          const DetailsWidget = components?.Details;
          return CalloutWidget &&
            NoteWidget &&
            LineBreakWidget &&
            DetailsWidget ? (
            <>
              <CalloutWidget type="warning" title="Concentration risk">
                watch the West
              </CalloutWidget>
              <NoteWidget>source: warehouse</NoteWidget>
              <LineBreakWidget lines={2} />
              <DetailsWidget title="Metric definitions">defs</DetailsWidget>
            </>
          ) : (
            <p>widget missing</p>
          );
        },
      }),
    );

    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent("watch the West");
    expect(screen.getByText("source: warehouse")).toBeInTheDocument();
    expect(document.querySelectorAll("br")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Metric definitions" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("renders the logic blocks through the component map", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          const ConditionalWidget = components?.Conditional;
          const IfWidget = components?.If;
          const ElseWidget = components?.Else;
          return ConditionalWidget && IfWidget && ElseWidget ? (
            <ConditionalWidget>
              <IfWidget data="orders">rows</IfWidget>
              <ElseWidget>none</ElseWidget>
            </ConditionalWidget>
          ) : (
            <p>widget missing</p>
          );
        },
      }),
    );

    // No query registry on this page: the branch counts nothing and says so,
    // which is exactly the path a registered `<If>` takes.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent('no query named "orders"');
  });

  it("renders the repeat block through the component map", async () => {
    renderPage(
      compiledPage({
        default: ({ components }) => {
          const RepeatWidget = components?.Repeat;
          return RepeatWidget ? (
            <RepeatWidget data="orders" column="region" id="by_region">
              <p>one region's section</p>
            </RepeatWidget>
          ) : (
            <p>widget missing</p>
          );
        },
      }),
    );

    // No query registry on this page: the repeat has no values to iterate and
    // names the missing query, which is the path a registered `<Repeat>` takes.
    expect(await screen.findByRole("alert")).toHaveTextContent(
      'no query named "orders"',
    );
  });

  it("hides the toc when its layout sets table_of_contents: false", async () => {
    renderPage(
      compiledPage({
        layout: { table_of_contents: false },
        default: twoSections,
      }),
    );

    await screen.findByRole("main");
    expect(
      screen.queryByRole("navigation", { name: "On this page" }),
    ).toBeNull();
  });

  // The router merges validated front-matter into `layout`; an unvalidated
  // raw key such as `table_of_contents: "no"` never reaches it.
  it("keeps the toc when only the raw front-matter names table_of_contents", async () => {
    renderPage(
      compiledPage({
        frontmatter: { table_of_contents: false },
        default: twoSections,
      }),
    );

    await screen.findByRole("navigation", { name: "On this page" });
  });

  it("names the toc with its layout's table_of_contents_label", async () => {
    renderPage(
      compiledPage({
        layout: { table_of_contents_label: "Contents" },
        default: twoSections,
      }),
    );

    await screen.findByRole("navigation", { name: "Contents" });
  });

  // jsdom computes no layout, so the width caps are asserted as the
  // Tailwind classes that carry them.
  it.each([{}, { page_width: "article" as const }])(
    "keeps the reading column caps for layout %o",
    async (layout) => {
      renderPage(compiledPage({ layout }));

      const main = await screen.findByRole("main");
      expect(main).toHaveClass("max-w-4xl");
      expect(main.parentElement).toHaveClass("max-w-6xl");
    },
  );

  it("drops both width caps when the page sets page_width: full", async () => {
    renderPage(compiledPage({ layout: { page_width: "full" } }));

    const main = await screen.findByRole("main");
    expect(main).not.toHaveClass("max-w-4xl");
    expect(main.parentElement).not.toHaveClass("max-w-6xl");
  });
});

describe("MarkdownPage cards", () => {
  // A big value and a callout side by side: the value is carded, the
  // callout is prose chrome and never is.
  function kpiPage(layout: CompiledPageModule["layout"]): CompiledPageModule {
    return compiledPage({
      layout,
      sqlBlocks: [{ name: "kpi", sql: "select 1 as total" }],
      default: ({ components }) => {
        const BigValue = components?.BigValue ?? "div";
        const Callout = components?.Callout ?? "div";
        return (
          <>
            <BigValue data="kpi" />
            <Callout>note</Callout>
          </>
        );
      },
    });
  }

  const cards = () => document.querySelectorAll("[data-widget-card]");

  it("puts a big value on a card and leaves the callout bare", async () => {
    // Arrange / Act
    renderPage(kpiPage({ cards: true }), "biac", new FakeDuckDb());

    // Assert
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.getByText("note").closest("[data-widget-card]")).toBeNull();
    expect(document.querySelector("[data-cards]")).toHaveClass(
      "bg-card-mode-background",
    );
  });

  it.each([{}, { cards: false }])(
    "cards nothing and tints nothing for layout %o",
    async (layout) => {
      // Arrange / Act
      renderPage(kpiPage(layout), "biac", new FakeDuckDb());

      // Assert
      await screen.findByText("note");
      expect(cards()).toHaveLength(0);
      expect(document.querySelector("[data-cards]")).toBeNull();
    },
  );
});
