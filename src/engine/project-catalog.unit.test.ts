import { afterEach, describe, expect, it } from "vitest";
import { makeCatalog, settle } from "../../test/lib/project-catalog.js";
import { cleanupProjects } from "../../test/lib/temp-project.js";

afterEach(() => {
  cleanupProjects();
});

describe("project catalog pages", () => {
  it("lists every page with route, file and title in route order", async () => {
    const catalog = makeCatalog({
      "pages/index.md": "# Home\n",
      "pages/weekly-review.md":
        "---\ntitle: Weekly Review\n---\n# Weekly Review\n",
      "pages/nested/report.mdx": "# Nested report\n",
    });

    await expect(catalog.listPages()).resolves.toEqual([
      { route: "/", file: "pages/index.md", title: "Home" },
      {
        route: "/nested/report",
        file: "pages/nested/report.mdx",
        title: "Report",
      },
      {
        route: "/weekly-review",
        file: "pages/weekly-review.md",
        title: "Weekly Review",
      },
    ]);
  });

  it("reads a page's raw markdown source by route", async () => {
    const source = "---\ntitle: Weekly Review\n---\n# Weekly Review\n\nBody.\n";
    const catalog = makeCatalog({
      "pages/weekly-review.md": source,
    });

    await expect(catalog.readPage("/weekly-review")).resolves.toBe(source);
  });

  it("names an unknown route and the expected source of routes", async () => {
    const catalog = makeCatalog({ "pages/index.md": "# Home\n" });

    const outcome = await settle(() => catalog.readPage("/missing"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Unknown page route "/missing"');
    expect(outcome.message).toContain("list_pages");
  });
});

function queryProject(): Record<string, string> {
  return {
    "biac.config.ts":
      'export default { sql: { channels: "data/channels.csv" } };\n',
    "pages/index.md": "# Home\n",
    "pages/other.md": "# Other\n\n```sql totals\nselect 2 as total\n```\n",
    "pages/weekly.md":
      "---\ntitle: Weekly\nsql:\n  orders: data/orders.csv\n---\n# Weekly\n\n```sql totals\nselect region, count(*) as n from orders group by region order by region\n```\n",
    "queries/revenue.sql": "select sum(n) as revenue from orders\n",
    "queries/sales/totals.sql": "select 3 as total\n",
    "data/channels.csv": "id\n1\n",
    "data/orders.csv": "region,n\nwest,2\n",
  };
}

describe("project catalog queries", () => {
  it("lists inline blocks, query files and sql: tables", async () => {
    const catalog = makeCatalog(queryProject());

    await expect(catalog.listQueries()).resolves.toEqual({
      blocks: [
        { name: "totals", page: "/other", file: "pages/other.md" },
        { name: "totals", page: "/weekly", file: "pages/weekly.md" },
      ],
      files: [
        { name: "/queries/revenue", file: "queries/revenue.sql" },
        { name: "/queries/sales/totals", file: "queries/sales/totals.sql" },
      ],
      tables: [
        {
          name: "channels",
          source: "data/channels.csv",
          scope: "config",
        },
        {
          name: "orders",
          source: "data/orders.csv",
          scope: "page",
          page: "/weekly",
        },
      ],
    });
  });

  it("reads an inline block and a query file by name", async () => {
    const catalog = makeCatalog(queryProject());

    await expect(catalog.readQuery("totals", "/weekly")).resolves.toBe(
      "select region, count(*) as n from orders group by region order by region",
    );
    await expect(catalog.readQuery("/queries/revenue")).resolves.toBe(
      "select sum(n) as revenue from orders\n",
    );
  });

  it.each([
    "/queries//known",
    "/queries/./known",
    "/queries/sub/../known",
    "/queries/known/",
  ])("rejects non-canonical query file name %j", async (candidate) => {
    const catalog = makeCatalog({
      "pages/index.md": "# Home\n",
      "queries/known.sql": "select 1\n",
    });

    const outcome = await settle(() => catalog.readQuery(candidate));

    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.message).toContain(
      `Unknown query ${JSON.stringify(candidate)}`,
    );
    expect(outcome.message).toContain("list_queries");
  });

  it("asks for page when an inline name is declared on several pages", async () => {
    const catalog = makeCatalog(queryProject());

    const outcome = await settle(() => catalog.readQuery("totals"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Ambiguous query "totals"');
    expect(outcome.message).toContain("/other");
    expect(outcome.message).toContain("/weekly");
    expect(outcome.message).toContain("Pass page");
  });

  it("names an unknown query and the expected source of names", async () => {
    const catalog = makeCatalog(queryProject());

    const outcome = await settle(() => catalog.readQuery("missing"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Unknown query "missing"');
    expect(outcome.message).toContain("list_queries");
  });

  it("surfaces a broken page's compile error while still listing the page", async () => {
    const catalog = makeCatalog({
      "pages/broken.md":
        "```sql totals\nselect 1\n```\n\n```sql totals\nselect 2\n```\n",
    });

    await expect(catalog.listPages()).resolves.toEqual([
      { route: "/broken", file: "pages/broken.md", title: "Broken" },
    ]);
    const outcome = await settle(() => catalog.listQueries());

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain("pages/broken.md");
    expect(outcome.message).toContain('Duplicate sql block name "totals"');
  });
});

function sourceProject(): Record<string, string | Buffer> {
  return {
    "biac.config.ts": `export default {
      sql: { channels: "data/channels.csv", orders: "data/orders.csv" },
      sources: {
        warehouse: { url: "data/warehouse.duckdb" },
        orders: { url: "https://data.example.com/orders.duckdb" }
      }
    };\n`,
    "pages/weekly.md":
      "---\ntitle: Weekly\nsql:\n  weekly_orders: data/weekly.csv\n---\n# Weekly\n",
    "data/channels.csv": "id\n1\n",
    "data/orders.csv": "region,n\nwest,2\n",
    "data/orders.parquet": Buffer.from([0, 1, 2]),
    "data/weekly.csv": "week,n\n1,3\n",
    "data/nested/logo.svg": "<svg/>",
    "data/warehouse.duckdb": Buffer.from([0, 1, 2]),
  };
}

describe("project catalog sources", () => {
  it("lists declared sources, sql: tables and data/ files", async () => {
    const catalog = makeCatalog(sourceProject());

    await expect(catalog.listSources()).resolves.toEqual({
      sources: [
        { name: "orders", url: "https://data.example.com/orders.duckdb" },
        { name: "warehouse", url: "data/warehouse.duckdb" },
      ],
      tables: [
        {
          name: "channels",
          source: "data/channels.csv",
          scope: "config",
        },
        { name: "orders", source: "data/orders.csv", scope: "config" },
        {
          name: "weekly_orders",
          source: "data/weekly.csv",
          scope: "page",
          page: "/weekly",
        },
      ],
      files: [
        "data/channels.csv",
        "data/nested/logo.svg",
        "data/orders.csv",
        "data/orders.parquet",
        "data/warehouse.duckdb",
        "data/weekly.csv",
      ],
    });
  });

  it("reads source and table definitions as JSON", async () => {
    const catalog = makeCatalog(sourceProject());

    const source = JSON.parse(await catalog.readSource("warehouse"));
    const table = JSON.parse(await catalog.readSource("weekly_orders"));

    expect(source).toEqual({
      kind: "source",
      name: "warehouse",
      url: "data/warehouse.duckdb",
    });
    expect(table).toEqual({
      kind: "table",
      name: "weekly_orders",
      source: "data/weekly.csv",
      scope: "page",
      page: "/weekly",
    });
  });

  it("reads a text data file's bytes as UTF-8 text", async () => {
    const catalog = makeCatalog(sourceProject());

    await expect(catalog.readSource("data/channels.csv")).resolves.toBe(
      "id\n1\n",
    );
    await expect(catalog.readSource("data/nested/logo.svg")).resolves.toBe(
      "<svg/>",
    );
  });

  it("asks for kind when a source and a table share a name", async () => {
    const catalog = makeCatalog(sourceProject());

    const ambiguous = await settle(() => catalog.readSource("orders"));
    const source = JSON.parse(await catalog.readSource("orders", "source"));
    const table = JSON.parse(await catalog.readSource("orders", "table"));

    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.message).toContain('Ambiguous source "orders"');
    expect(ambiguous.message).toContain("source");
    expect(ambiguous.message).toContain("table");
    expect(ambiguous.message).toContain("Pass kind");
    expect(source.url).toBe("https://data.example.com/orders.duckdb");
    expect(table.source).toBe("data/orders.csv");
  });

  it("asks for page when two pages declare the same table", async () => {
    const catalog = makeCatalog({
      "biac.config.ts": "export default {};\n",
      "pages/a.md": "---\ntitle: A\nsql:\n  dup: data/a.csv\n---\n# A\n",
      "pages/b.md": "---\ntitle: B\nsql:\n  dup: data/b.csv\n---\n# B\n",
      "data/a.csv": "a\n1\n",
      "data/b.csv": "b\n2\n",
    });

    const ambiguous = await settle(() => catalog.readSource("dup"));
    const chosen = JSON.parse(await catalog.readSource("dup", "table", "/b"));

    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.message).toContain('Ambiguous source "dup"');
    expect(ambiguous.message).toContain("/a");
    expect(ambiguous.message).toContain("/b");
    expect(chosen).toEqual({
      kind: "table",
      name: "dup",
      source: "data/b.csv",
      scope: "page",
      page: "/b",
    });
  });

  it("applies page only to page-scoped tables when disambiguating", async () => {
    const catalog = makeCatalog(sourceProject());

    const source = JSON.parse(
      await catalog.readSource("warehouse", undefined, "/weekly"),
    );
    const collision = await settle(() =>
      catalog.readSource("orders", undefined, "/weekly"),
    );

    expect(source.name).toBe("warehouse");
    expect(collision.ok).toBe(false);
    expect(collision.message).toContain('Ambiguous source "orders"');
  });

  it("refuses to decode a binary data file as text", async () => {
    const catalog = makeCatalog(sourceProject());

    const outcome = await settle(() =>
      catalog.readSource("data/orders.parquet"),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('"data/orders.parquet"');
    expect(outcome.message).toContain("application/vnd.apache.parquet");
    expect(outcome.message).toContain("Expected a text data file");
  });

  it("names an unknown source and the expected source of names", async () => {
    const catalog = makeCatalog(sourceProject());

    const outcome = await settle(() => catalog.readSource("missing"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Unknown source "missing"');
    expect(outcome.message).toContain("list_sources");
  });
});

const KPI_CARD = `---
description: One figure with its caption
attributes:
  title:
    type: string
    required: true
  data:
    type: query
---

## {{$title}}

<BigValue data="{{$data}}" column="total" />
`;

const REVENUE_SPARK = `---
attributes:
  region:
    type: string
    required: true
    options: [North, South]
---

**{{$region}}** revenue <Sparkline data="weekly" x="week" y="revenue" />
`;

function componentProject(): Record<string, string> {
  return {
    "biac.config.ts": "export default {};\n",
    "pages/index.md": "# Home\n",
    "components/KpiCard.md": KPI_CARD,
    "components/RevenueSpark.md": REVENUE_SPARK,
  };
}

describe("project catalog components", () => {
  it("lists every component with tag name, file, description and attributes", async () => {
    const catalog = makeCatalog(componentProject());

    await expect(catalog.listComponents()).resolves.toEqual([
      {
        name: "KpiCard",
        file: "components/KpiCard.md",
        description: "One figure with its caption",
        attributes: {
          title: { type: "string", required: true },
          data: { type: "query", required: false },
        },
      },
      {
        name: "RevenueSpark",
        file: "components/RevenueSpark.md",
        attributes: {
          region: {
            type: "string",
            required: true,
            options: ["North", "South"],
          },
        },
      },
    ]);
  });

  it("lists no components when the project has no components/ directory", async () => {
    const catalog = makeCatalog({ "pages/index.md": "# Home\n" });

    await expect(catalog.listComponents()).resolves.toEqual([]);
  });

  it("reads a component's markdown source by its tag name", async () => {
    const catalog = makeCatalog(componentProject());

    await expect(catalog.readComponent("KpiCard")).resolves.toBe(KPI_CARD);
  });

  it("suggests the closest component and names list_components", async () => {
    const catalog = makeCatalog(componentProject());

    const outcome = await settle(() => catalog.readComponent("KpiKard"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Unknown component "KpiKard"');
    expect(outcome.message).toContain("list_components");
    expect(outcome.message).toContain("did you mean KpiCard?");
  });

  it("says so when the project declares no components at all", async () => {
    const catalog = makeCatalog({ "pages/index.md": "# Home\n" });

    const outcome = await settle(() => catalog.readComponent("KpiCard"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Unknown component "KpiCard"');
    expect(outcome.message).toContain("declares no components");
  });

  it("refuses a name that climbs out of components/", async () => {
    const catalog = makeCatalog(componentProject());

    const outcome = await settle(() =>
      catalog.readComponent("../pages/index.md"),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain("Unknown component");
    expect(outcome.message).toContain('"../pages/index.md"');
  });

  it("refuses an absolute path", async () => {
    const catalog = makeCatalog(componentProject());

    const outcome = await settle(() => catalog.readComponent("/etc/passwd"));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('Unknown component "/etc/passwd"');
  });

  it("reports a broken component file at its file, as the compile does", async () => {
    const catalog = makeCatalog({
      ...componentProject(),
      "components/Broken.md": "---\ntype: component\n---\n\n# Broken\n",
    });

    const outcome = await settle(() => catalog.listComponents());

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain("components/Broken.md");
    expect(outcome.message).toContain('unknown front-matter key "type"');
  });
});
