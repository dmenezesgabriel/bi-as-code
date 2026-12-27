import { describe, expect, it } from "vitest";
import { manifestModuleSource } from "./manifest-module.js";
import type { DiscoveredPageEntry } from "./types.js";

const index: DiscoveredPageEntry = {
  route: "/",
  file: "pages/index.md",
  isIndex: true,
  title: "Home",
};
const report: DiscoveredPageEntry = {
  route: "/report",
  file: "pages/report.md",
  isIndex: false,
  sidebarPosition: 2,
};

describe("manifest entries", () => {
  it("serves each page's route, file and nav fields", () => {
    const source = manifestModuleSource([index, report], {});

    expect(source).toContain(
      '{ route: "/", file: "pages/index.md", isIndex: true, title: "Home", load:',
    );
    expect(source).toContain(
      '{ route: "/report", file: "pages/report.md", isIndex: false, sidebarPosition: 2, load:',
    );
  });

  it("loads a hot-swapped module before falling back to the lazy import", () => {
    const source = manifestModuleSource([report], {});

    expect(source).toContain(
      'load: async () => hotPageModules.get("pages/report.md") ?? import("virtual:biac-page/pages/report.md")',
    );
  });

  it("exports the nav tree built from the entries", () => {
    const source = manifestModuleSource([index], {});

    expect(source).toContain(
      'export const navTree = {"rootPages":[{"name":"Home","href":"/"}],"directories":[]};',
    );
  });

  it("carries a page's icon into the nav tree, not the page row", () => {
    const source = manifestModuleSource([{ ...index, icon: "house" }], {});

    expect(source).toContain('{"name":"Home","href":"/","icon":"house"}');
    expect(source).not.toContain("icon: ");
  });

  it("carries only the page's and project's tables its blocks name", () => {
    const source = manifestModuleSource(
      [{ ...report, sqlTables: { orders: "data/orders.parquet" } }],
      {},
      { flights: "data/flights.csv", penguins: "data/penguins.csv" },
      new Map([
        [
          report.file,
          [
            {
              name: "q",
              sql: "select * from orders join flights using (id)",
            },
          ],
        ],
      ]),
    );

    expect(source).toContain(
      'sqlTables: {"orders":"data/orders.parquet","flights":"data/flights.csv"},',
    );
    expect(source).not.toContain("penguins");
  });

  it("omits sqlTables on a route with no SQL at all, even with project tables", () => {
    const source = manifestModuleSource(
      [report],
      {},
      { flights: "data/flights.csv" },
    );

    expect(source).not.toContain("sqlTables:");
  });

  it("omits sqlTables on a prose page the project declares tables for", () => {
    const source = manifestModuleSource(
      [{ ...report, sqlTables: { orders: "data/orders.parquet" } }],
      {},
      { flights: "data/flights.csv" },
      new Map([[report.file, []]]),
    );

    expect(source).not.toContain("sqlTables:");
  });

  it("serves a page's chrome switches on its row, before its module loads", () => {
    const embed = { ...report, sidebar: false, header: true };

    const source = manifestModuleSource([embed], {});

    expect(source).toContain(
      "isIndex: false, sidebarPosition: 2, sidebar: false, header: true, load:",
    );
  });

  it("names a nav folder by its configured title", () => {
    const nested: DiscoveredPageEntry = {
      route: "/nested/page",
      file: "pages/nested/page.md",
      isIndex: false,
    };

    const source = manifestModuleSource([nested], {
      "pages/nested": { title: "Planning" },
    });

    expect(source).toContain('"id":"nested","name":"Planning"');
  });
});

describe("values embedded in the generated module", () => {
  // A page's file name and title come from the project directory. JSON is
  // not always safe JavaScript to embed: U+2028/U+2029 ended a string literal
  // before ES2019, and `</script` closes an inline script when the module is
  // ever inlined into HTML.
  const hostile: DiscoveredPageEntry = {
    route: "/odd",
    file: "pages/a\u2028b\u2029c</script>.md",
    isIndex: false,
    title: "T\u2028</script>",
  };

  it("escapes line separators and markup characters in every literal", () => {
    const source = manifestModuleSource([hostile], {});

    expect(source).not.toMatch(/[\u2028\u2029]/);
    expect(source).not.toContain("</script");
  });

  it("keeps the literal's value: the escapes are plain JSON string escapes", () => {
    const source = manifestModuleSource([hostile], {});
    const file = /file: ("[^\n]*?"), isIndex/.exec(source)?.[1] ?? "";

    expect(JSON.parse(file)).toBe(hostile.file);
  });
});

describe("hot page updates", () => {
  it("accepts every page module as a literal HMR dependency", () => {
    const source = manifestModuleSource([index, report], {});

    expect(source).toContain(
      'import.meta.hot.accept(["virtual:biac-page/pages/index.md", "virtual:biac-page/pages/report.md"],',
    );
  });

  it("guards the accept block so a production build drops it", () => {
    const source = manifestModuleSource([index], {});

    expect(source).toMatch(
      /if \(import\.meta\.hot\) \{\n {2}import\.meta\.hot\.accept/,
    );
  });

  it("exports a page-update subscription even when there are no pages", () => {
    const source = manifestModuleSource([], {});

    expect(source).toContain("export function subscribePageUpdates(listener)");
    expect(source).not.toContain("import.meta.hot");
  });
});

describe("snapshot-complete manifest rows", () => {
  it("marks only the pages whose snapshots cover every block", () => {
    const source = manifestModuleSource(
      [report, { ...report, file: "pages/static.md", route: "/static" }],
      {},
      {},
      new Map(),
      new Set(["pages/static.md"]),
    );

    expect(source).toContain(
      '{ route: "/static", file: "pages/static.md", isIndex: false, sidebarPosition: 2, querySnapshots: true, load:',
    );
    expect(source).toContain(
      '{ route: "/report", file: "pages/report.md", isIndex: false, sidebarPosition: 2, load:',
    );
  });
});
