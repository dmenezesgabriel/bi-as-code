import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { NO_BRAND } from "./brand-config.js";
import { compilePage } from "./compile-page.js";
import { NO_QUERY_FILES } from "./query-files.js";
import type {
  CompiledPage,
  ComponentFiles,
  Includes,
  PartialFiles,
  QueryFiles,
  ResolvedTranslations,
} from "./types.js";

const compile = (markdown: string, filePath = "pages/page.md") =>
  compilePage(markdown, filePath);

let moduleDir: string | undefined;

afterEach(() => {
  if (moduleDir) rmSync(moduleDir, { recursive: true, force: true });
  moduleDir = undefined;
});

/**
 * Emitted page modules are real ESM — write `code` under `node_modules/.tmp/`
 * (gitignored, and the nearest `node_modules` ancestor resolves
 * `react/jsx-runtime`) and import it back.
 */
async function importCompiledModule(code: string): Promise<{
  default: unknown;
  frontmatter: unknown;
  title: unknown;
  sqlBlocks: unknown;
  sqlTables: unknown;
  resolvedSqlTables: unknown;
  layout: unknown;
  brandCss: unknown;
}> {
  const tmpParent = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../node_modules/.tmp",
  );
  mkdirSync(tmpParent, { recursive: true });
  moduleDir = mkdtempSync(join(tmpParent, "biac-page-"));
  const file = join(moduleDir, "page.mjs");
  writeFileSync(file, code);
  return import(pathToFileURL(file).href);
}

describe("front-matter", () => {
  it("parses the front-matter block into frontmatter", async () => {
    const page = await compile(
      "---\ntitle: Report\ndraft: true\n---\n# Body\n",
    );

    expect(page.frontmatter).toEqual({ title: "Report", draft: true });
  });

  it("yields an empty frontmatter object when the file has none", async () => {
    const page = await compile("# Just a heading\n");

    expect(page.frontmatter).toEqual({});
  });

  it("rejects on invalid YAML", async () => {
    await expect(compile("---\ntitle: [unclosed\n---\n")).rejects.toThrow();
  });

  it("rejects invalid YAML at its line and column in the file", async () => {
    const failure = await compile("---\ntitle: Weekly review: x\n---\n").catch(
      (error: unknown) => error,
    );

    expect(failure).toMatchObject({ line: 2, column: 8 });
    expect((failure as Error).message).not.toMatch(/ at line 1/);
  });

  it("rejects front-matter that is not a YAML mapping", async () => {
    await expect(compile("---\n- a\n- b\n---\n")).rejects.toThrow(
      /expected a YAML mapping/,
    );
  });
});

describe("title", () => {
  it("prefers the front-matter title over the first h1", async () => {
    const page = await compile(
      "---\ntitle: From front matter\n---\n# From h1\n",
    );

    expect(page.title).toBe("From front matter");
  });

  it("falls back to the first h1 when no title key exists", async () => {
    const page = await compile("# Heading title\n\nprose\n");

    expect(page.title).toBe("Heading title");
  });

  it("treats an explicit null title as untitled, not as a fallback", async () => {
    const page = await compile("---\ntitle:\n---\n# Ignored h1\n");

    expect(page.title).toBeNull();
  });

  it("is null when neither front-matter nor h1 provide one", async () => {
    const page = await compile("plain prose\n");

    expect(page.title).toBeNull();
  });

  it("flattens inline markup in the h1 to plain text", async () => {
    const page = await compile("# Hello *world* `code`\n");

    expect(page.title).toBe("Hello world code");
  });

  it("skips an empty h1 and uses the next non-empty one", async () => {
    const page = await compile("#\n\n# Second\n");

    expect(page.title).toBe("Second");
  });
});

describe("sql blocks", () => {
  it("extracts a named sql fence into sqlBlocks", async () => {
    const page = await compile("```sql orders\nselect * from orders\n```\n");

    expect(page.sqlBlocks).toEqual([
      { name: "orders", sql: "select * from orders" },
    ]);
  });

  it("keeps an unnamed sql fence as a plain code block", async () => {
    const page = await compile("```sql\nselect 1\n```\n");

    expect(page.sqlBlocks).toEqual([]);
    // Still code, not a query: the fence reaches the page with its
    // language class (and, since the compile, its highlighted tokens).
    expect(page.code).toContain("language-sql");
  });

  it("trims the fence meta and ignores whitespace-only meta", async () => {
    const page = await compile(
      "```sql   \nselect 1\n```\n\n```sql   orders  \nselect 2\n```\n",
    );

    expect(page.sqlBlocks).toEqual([{ name: "orders", sql: "select 2" }]);
  });

  it("preserves declaration order across multiple named blocks", async () => {
    const page = await compile(
      "```sql a\nselect 1\n```\n\ntext\n\n```sql b\nselect 2\n```\n",
    );

    expect(page.sqlBlocks.map((b) => b.name)).toEqual(["a", "b"]);
  });

  it("rejects a duplicate block name naming the file and line", async () => {
    const markdown =
      "```sql orders\nselect 1\n```\n\n```sql orders\nselect 2\n```\n";

    await expect(compile(markdown, "pages/dup.md")).rejects.toThrow(
      /Duplicate sql block name "orders" at pages\/dup\.md:5/,
    );
  });

  it("carries a named fence's name onto the rendered code element", async () => {
    const page = await compile("```sql orders\nselect 1\n```\n");

    expect(page.code).toContain('meta: "orders"');
  });

  it("registers the name without its display flags", async () => {
    const page = await compile("```sql orders echo display\nselect 1\n```\n");

    expect(page.sqlBlocks).toEqual([{ name: "orders", sql: "select 1" }]);
  });

  it("detects a duplicate on the bare name across differing flags", async () => {
    const markdown =
      "```sql orders echo\nselect 1\n```\n\n```sql orders\nselect 2\n```\n";

    await expect(compile(markdown, "pages/dup.md")).rejects.toThrow(
      /Duplicate sql block name "orders" at pages\/dup\.md:5/,
    );
  });

  it("carries the flags that are on onto the rendered code element", async () => {
    const page = await compile("```sql orders echo display\nselect 1\n```\n");

    expect(page.code).toContain('meta: "orders"');
    expect(page.code).toContain('echo: ""');
    expect(page.code).toContain('display: ""');
  });

  it("emits no prop for a flag that is off", async () => {
    const page = await compile("```sql orders echo=false\nselect 1\n```\n");

    expect(page.code).not.toContain("echo:");
    expect(page.code).not.toContain("display:");
  });

  it("rejects an unknown fence attribute naming the file and line", async () => {
    const markdown = "# Orders\n\n```sql orders shwo\nselect 1\n```\n";

    await expect(compile(markdown, "pages/typo.md")).rejects.toThrow(
      /Unknown sql block attribute "shwo" at pages\/typo\.md:3/,
    );
  });

  it("emits no meta prop for an unnamed sql fence", async () => {
    const page = await compile("```sql\nselect 1\n```\n");

    expect(page.code).not.toContain("meta:");
  });
});

describe("fence highlighting", () => {
  it("highlights a fence at compile time, in the theme's css variables", async () => {
    const page = await compile("```sql\nselect 1\n```\n");

    expect(page.code).toContain("shiki biac-tokens");
    expect(page.code).toContain("var(--shiki-background)");
    expect(page.code).toContain("var(--shiki-token-keyword)");
  });

  it("keeps a named block's meta on its code element under the highlight", async () => {
    // The flags themselves are pinned above; what matters here is that the
    // fence's identity on the code element survives the token replacement —
    // the SPA reads it to run the named query.
    const page = await compile("```sql orders echo display\nselect 1\n```\n");

    expect(page.code).toContain("shiki biac-tokens");
    expect(page.code).toContain('meta: "orders"');
  });

  it("leaves a fence in a language shiki does not bundle as plain code", async () => {
    const page = await compile("```not-a-language\nx = 1\n```\n");

    expect(page.code).not.toContain("shiki biac-tokens");
    expect(page.code).toContain("language-not-a-language");
  });

  it("highlights an mdx echo fence's markup too", async () => {
    const page = await compile(
      '```mdx echo\n<Note title="Hi">body</Note>\n```\n',
    );

    expect(page.code).toContain("shiki biac-tokens");
  });
});

describe("mdx echo fences", () => {
  it("renders a snippet's widget and shows its markup from one copy", async () => {
    const page = await compile('```mdx echo\n<Table data="orders" />\n```\n');

    expect(page.code).toContain("_jsx(Table, {");
    // The fence is still there beside it, in its own language: the compile
    // tokenizes its body, so the markup shows as tokens rather than one
    // string (see "fence highlighting").
    expect(page.code).toContain("language-mdx");
  });

  it("registers a named sql fence written inside a snippet", async () => {
    const markdown = "````mdx echo\n```sql orders\nselect 1\n```\n````\n";

    const page = await compile(markdown);

    expect(page.sqlBlocks).toEqual([{ name: "orders", sql: "select 1" }]);
  });

  it("resolves a query file a snippet's widget names", async () => {
    const queryFiles: QueryFiles = {
      read: async (name) => (name === "totals.sql" ? "select 2" : undefined),
      list: async () => ["totals.sql"],
    };
    const markdown = '```mdx echo\n<Table data="/queries/totals" />\n```\n';

    const page = await compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      queryFiles,
    );

    expect(page.sqlBlocks).toEqual([
      { name: "/queries/totals", sql: "select 2" },
    ]);
  });

  it("rejects a reserved filter id inside a snippet", async () => {
    const markdown = '```mdx echo\n<TextInput id="edit" />\n```\n';

    await expect(compile(markdown)).rejects.toThrow(
      'Reserved filter id "edit"',
    );
  });
});

describe("query files", () => {
  const queryFiles: QueryFiles = {
    read: async (name) => (name === "totals.sql" ? "select 2" : undefined),
    list: async () => ["totals.sql"],
  };

  it("emits a file a widget's data names after the page's fences", async () => {
    const markdown =
      '```sql orders\nselect 1\n```\n\n<Table data="/queries/totals" />\n';

    const page = await compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      queryFiles,
    );
    const module = await importCompiledModule(page.code);

    expect(module.sqlBlocks).toEqual([
      { name: "orders", sql: "select 1" },
      { name: "/queries/totals", sql: "select 2" },
    ]);
  });

  it("fails a page naming a missing file at its line and column", async () => {
    const markdown = '# T\n\n<Table data="/queries/total" />\n';

    const failure = await compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      queryFiles,
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining("(did you mean /queries/totals?)"),
      file: "pages/a.md",
      line: 3,
      column: 8,
    });
  });
});

describe("a data expression naming a query", () => {
  const islandFiles: QueryFiles = {
    read: async (name) => (name === "island.sql" ? "select 3" : undefined),
    list: async () => ["island.sql"],
  };

  it("emits a fence name as the string the string form emits", async () => {
    const markdown =
      "```sql orders\nselect 1\n```\n\n<Table data={orders} />\n";

    const page = await compile(markdown);

    expect(page.code).toContain('data: "orders"');
    expect(page.sqlBlocks).toEqual([{ name: "orders", sql: "select 1" }]);
  });

  it("emits a query file's root path and ships the file", async () => {
    const markdown = "export const x = 1\n\n<Table data={island} />\n";

    const page = await compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      islandFiles,
    );

    expect(page.code).toContain('data: "/queries/island"');
    expect(page.sqlBlocks).toEqual([
      { name: "/queries/island", sql: "select 3" },
    ]);
  });

  it("leaves an identifier the page binds as the page's own value", async () => {
    const markdown =
      'export const island = "/queries/island"\n\n<Table data={island} />\n';

    const page = await compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      islandFiles,
    );

    expect(page.code).toContain("data: island");
    expect(page.sqlBlocks).toEqual([]);
  });

  it("fails an identifier nothing declares, naming the closest declared name", async () => {
    const markdown = "```sql orders\nselect 1\n```\n\n<Table data={ordrs} />\n";

    const failure = await compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      islandFiles,
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining("(did you mean orders?)"),
      file: "pages/a.md",
      line: 5,
      column: 8,
    });
  });
});

describe("partials", () => {
  const queryFiles: QueryFiles = {
    read: async (name) => (name === "totals.sql" ? "select 2" : undefined),
    list: async () => ["totals.sql"],
  };
  const partialFiles = (files: Record<string, string>): PartialFiles => ({
    read: async (name) => files[name],
    list: async () => Object.keys(files),
  });
  const includes = (files: Record<string, string>): Includes => ({
    partials: partialFiles(files),
    components: { read: async () => undefined, list: async () => [] },
  });
  const compileWithPartials = (
    markdown: string,
    files: Record<string, string>,
  ) =>
    compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      queryFiles,
      undefined,
      includes(files),
    );

  it("renders the fragment's markup where the tag stood", async () => {
    const page = await compileWithPartials(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": "Every figure is sample data." },
    );

    expect(page.code).toContain("Every figure is sample data.");
  });

  it("reports every fragment the page read, from the project root", async () => {
    const page = await compileWithPartials(
      '<Partial file="/partials/note.md" />\n\n<Partial file="/partials/sections/footer.mdx" />\n',
      { "note.md": "Note.", "sections/footer.mdx": "Footer." },
    );

    expect(page.includedFiles).toEqual([
      "partials/note.md",
      "partials/sections/footer.mdx",
    ]);
  });

  it("registers a named fence written in the fragment on the page", async () => {
    const page = await compileWithPartials(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": "Text.\n\n```sql note_counts\nselect 1\n```\n" },
    );
    const module = await importCompiledModule(page.code);

    expect(module.sqlBlocks).toEqual([
      { name: "note_counts", sql: "select 1" },
    ]);
  });

  it("reads a query file a widget in the fragment names", async () => {
    const page = await compileWithPartials(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": '<Table data="/queries/totals" />\n' },
    );
    const module = await importCompiledModule(page.code);

    expect(module.sqlBlocks).toEqual([
      { name: "/queries/totals", sql: "select 2" },
    ]);
  });

  it("renders a partial a snippet's markup names, keeping the markup as code", async () => {
    const page = await compileWithPartials(
      '```mdx echo\n<Partial file="/partials/note.md" />\n```\n',
      { "note.md": "Included by a snippet." },
    );

    expect(page.code).toContain("Included by a snippet.");
    // The fence still shows its own markup: the include is expanded in the
    // rendered copy only.
    expect(page.code).toContain("/partials/note.md");
  });

  it("rejects a fence name the page already declares, naming the fragment and line", async () => {
    const markdown =
      '```sql note_counts\nselect 1\n```\n\n<Partial file="/partials/note.md" />\n';
    const failure = await compileWithPartials(markdown, {
      "note.md": "Text.\n\n```sql note_counts\nselect 2\n```\n",
    }).catch((error: unknown) => error);

    expect((failure as Error).message).toBe(
      'Duplicate sql block name "note_counts" at partials/note.md:3',
    );
  });

  it("names the fragment an unknown translation key is written in", async () => {
    const translations: ResolvedTranslations = {
      languages: ["en"],
      byLanguage: { en: { revenue: "Revenue" } },
    };
    const failure = await compilePage(
      '<Partial file="/partials/note.md" />\n',
      "pages/a.md",
      {},
      NO_BRAND,
      NO_QUERY_FILES,
      async () => translations,
      includes({ "note.md": "Total: {$translations.revenu}\n" }),
    ).catch((error: unknown) => error);

    expect((failure as Error).message).toContain(
      "Undefined translation key: $translations.revenu in partials/note.md",
    );
  });
});

describe("components", () => {
  const componentFiles = (files: Record<string, string>): ComponentFiles => ({
    read: async (name) => files[name],
    list: async () => Object.keys(files),
  });
  const compileWithComponents = (
    markdown: string,
    files: Record<string, string>,
  ) =>
    compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      NO_QUERY_FILES,
      undefined,
      {
        partials: { read: async () => undefined, list: async () => [] },
        components: componentFiles(files),
      },
    );
  const KPI_CARD = [
    "---",
    "attributes:",
    "  title:",
    "    type: string",
    "    required: true",
    "---",
    "",
    "## {{$title}}",
    "",
    "```sql total",
    "select 1",
    "```",
    "",
  ].join("\n");

  it("registers one block per call site, so a twice-called component cannot collide", async () => {
    const page = await compileWithComponents(
      '<KpiCard title="West" />\n\n<KpiCard title="East" />\n',
      { "KpiCard.md": KPI_CARD },
    );

    expect(page.sqlBlocks).toEqual([
      { name: "KpiCard@1:total", sql: "select 1" },
      { name: "KpiCard@2:total", sql: "select 1" },
    ]);
  });

  it("reports a call site's fault at its attribute, naming the component file", async () => {
    const failure = await compileWithComponents('<KpiCard titel="West" />\n', {
      "KpiCard.md": KPI_CARD,
    }).catch((error: unknown) => error);

    expect((failure as Error).message).toContain(
      '<KpiCard> has no attribute "titel" — it declares title (did you mean title?)',
    );
    expect((failure as Error).message).toContain("components/KpiCard.md");
    expect(failure).toMatchObject({ line: 1, column: 10 });
  });

  it("fails a required attribute its call site leaves out", async () => {
    const failure = await compileWithComponents("<KpiCard />\n", {
      "KpiCard.md": KPI_CARD,
    }).catch((error: unknown) => error);

    expect((failure as Error).message).toContain(
      '<KpiCard> needs "title" — it is required',
    );
    expect(failure).toMatchObject({ line: 1, column: 1 });
  });

  it("expands a query attribute naming a fence the page declares", async () => {
    const page = await compileWithComponents(
      '<KpiCard title="West" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      {
        "KpiCard.md":
          '---\nattributes:\n  title:\n    type: string\n    required: true\n  data:\n    type: query\n---\n\n<BigValue data="{{$data}}" />\n',
      },
    );

    expect(page.sqlBlocks).toEqual([{ name: "totals", sql: "select 1" }]);
    expect(page.code).toContain('"totals"');
  });

  it("reports the component file among the files the page read", async () => {
    const page = await compileWithComponents('<KpiCard title="West" />\n', {
      "KpiCard.md": KPI_CARD,
    });

    expect(page.includedFiles).toEqual(["components/KpiCard.md"]);
  });

  it("rejects a page's own fence name carrying the component separators", async () => {
    const failure = await compileWithPagesFence("KpiCard@1:total").catch(
      (error: unknown) => error,
    );

    expect((failure as Error).message).toContain(
      'sql block name "KpiCard@1:total" at pages/a.md:1',
    );
    expect((failure as Error).message).toContain("reserved");
  });

  it("rejects a page's own fence name carrying a colon", async () => {
    const failure = await compileWithPagesFence("westsales:total").catch(
      (error: unknown) => error,
    );

    expect((failure as Error).message).toContain("reserved");
  });
});

/** Compiles a page whose only block is the fence named `name`. */
function compileWithPagesFence(name: string): Promise<CompiledPage> {
  return compilePage(
    ["```sql " + name, "select 1", "```", ""].join("\n"),
    "pages/a.md",
  );
}

describe("translations", () => {
  const translations: ResolvedTranslations = {
    languages: ["en"],
    byLanguage: { en: { revenue: "Revenue" } },
  };
  const compileWithTranslations = (markdown: string) =>
    compilePage(
      markdown,
      "pages/a.md",
      {},
      NO_BRAND,
      NO_QUERY_FILES,
      async () => translations,
    );

  it("reports a page that reads $translations", async () => {
    const page = await compileWithTranslations("# {$translations.revenue}\n");

    expect(page.readsTranslations).toBe(true);
    expect(page.code).toContain('from "virtual:biac-translations"');
  });

  it("reports a page that does not, exporting no translations", async () => {
    const page = await compileWithTranslations("# Revenue\n");

    expect(page.readsTranslations).toBe(false);
    expect(page.code).not.toContain("translationsFor");
  });

  it("exports translationsFor from a page whose sql fence reads $translations", async () => {
    const page = await compileWithTranslations(
      "```sql q\nselect {{ $translations.revenue }}\n```\n",
    );

    expect(page.readsTranslations).toBe(true);
    expect(page.code).toContain(
      'export {translationsFor} from "virtual:biac-translations";',
    );
  });

  it("reports a page whose query file reads $translations", async () => {
    const queryFiles: QueryFiles = {
      read: async () => "select {{$translations.revenue}}",
      list: async () => ["labels.sql"],
    };

    const page = await compilePage(
      '<Table data="/queries/labels" />\n',
      "pages/a.md",
      {},
      NO_BRAND,
      queryFiles,
      async () => translations,
    );

    expect(page.readsTranslations).toBe(true);
  });

  it("fails an unknown key at its line in the file, front-matter included", async () => {
    const failure = await compileWithTranslations(
      "---\ntitle: T\n---\n\n# {$translations.revenu}\n",
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message:
        "Undefined translation key: $translations.revenu (did you mean $translations.revenue?)",
      line: 5,
      column: 4,
    });
  });
});

describe("sql front-matter", () => {
  it("extracts the sql: key into sqlTables", async () => {
    const page = await compile(
      "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n",
    );

    expect(page.sqlTables).toEqual({ orders: "data/orders.csv" });
  });

  it("yields an empty map when the page declares no sql key", async () => {
    const page = await compile("# Body\n");

    expect(page.sqlTables).toEqual({});
  });

  it("rejects a sql key that is not a name → path mapping", async () => {
    await expect(
      compile("---\nsql:\n  - data/orders.csv\n---\n# Body\n"),
    ).rejects.toThrow(/sql: expected a mapping/);
  });

  it("rejects a source outside data/ naming the page file", async () => {
    await expect(
      compile(
        "---\nsql:\n  orders: pages/orders.csv\n---\n# Body\n",
        "pages/a.md",
      ),
    ).rejects.toThrow(/pages\/a\.md/);
  });

  it("rejects a table name already declared by biac.config.ts", async () => {
    await expect(
      compilePage(
        "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n",
        "pages/a.md",
        { orders: "data/shared.parquet" },
      ),
    ).rejects.toThrow(
      /Invalid front-matter in pages\/a\.md — sql\.orders:.*biac\.config\.ts/,
    );
  });

  it("compiles cleanly when page and config table names are disjoint", async () => {
    const page = await compilePage(
      "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n",
      "pages/a.md",
      { other: "data/other.csv" },
    );

    expect(page.sqlTables).toEqual({ orders: "data/orders.csv" });
  });

  it("resolves only the config and page tables the page's blocks name", async () => {
    const page = await compilePage(
      "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n\n```sql q\nselect * from orders join flights using (id)\n```\n",
      "pages/a.md",
      {
        flights: "data/flights.csv",
        penguins: "data/penguins.csv",
      },
    );

    expect(page.resolvedSqlTables).toEqual({
      orders: "data/orders.csv",
      flights: "data/flights.csv",
    });
  });

  it("resolves no tables for a prose page or a block that names none", async () => {
    const prose = await compilePage(
      "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n",
      "pages/prose.md",
      { flights: "data/flights.csv" },
    );
    const literal = await compilePage(
      "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n\n```sql q\nselect 1\n```\n",
      "pages/literal.md",
      { flights: "data/flights.csv" },
    );

    expect(prose.resolvedSqlTables).toEqual({});
    expect(literal.resolvedSqlTables).toEqual({});
  });
});

describe("layout front-matter", () => {
  it("carries page_width into layout", async () => {
    const page = await compile("---\npage_width: full\n---\n# Body\n");

    expect(page.layout).toEqual({ page_width: "full" });
  });

  it("carries cards into layout", async () => {
    const page = await compile("---\ncards: true\n---\n# Body\n");

    expect(page.layout).toEqual({ cards: true });
  });

  it("rejects a non-boolean cards naming the page file", async () => {
    await expect(
      compile("---\ncards: yes please\n---\n# Body\n", "pages/a.md"),
    ).rejects.toThrow(
      'Invalid front-matter in pages/a.md — cards: expected a boolean, got "yes please"',
    );
  });

  it("leaves layout empty when the page sets no page_width", async () => {
    const page = await compile("# Body\n");

    expect(page.layout).toEqual({});
  });

  it("rejects a page_width outside article | full naming the page file", async () => {
    await expect(
      compile("---\npage_width: wide\n---\n# Body\n", "pages/a.md"),
    ).rejects.toThrow(
      'Invalid front-matter in pages/a.md — page_width: expected "article" | "full", got "wide"',
    );
  });
});

describe("icon front-matter", () => {
  it("compiles a page whose icon is a catalog name", async () => {
    const page = await compile("---\nicon: calendar\n---\n# Body\n");

    expect(page.frontmatter.icon).toBe("calendar");
  });

  it("rejects an icon outside the catalog naming the page file and the closest name", async () => {
    await expect(
      compile("---\nicon: calender\n---\n# Body\n", "pages/a.md"),
    ).rejects.toThrow(
      /^Invalid front-matter in pages\/a\.md — icon: expected one of .*, got "calender" \(did you mean calendar\?\)$/,
    );
  });
});

describe("search front-matter", () => {
  it("compiles a page with index and keywords", async () => {
    const source = "---\nindex: false\nkeywords: [margin]\n---\n# Body\n";

    const page = await compile(source);

    expect(page.frontmatter).toMatchObject({ index: false });
  });

  it("rejects a non-boolean index naming the page file", async () => {
    await expect(
      compile("---\nindex: no way\n---\n# Body\n", "pages/a.md"),
    ).rejects.toThrow(
      /^Invalid front-matter in pages\/a\.md — index: expected true \| false, got "no way"$/,
    );
  });
});

describe("chrome front-matter", () => {
  it("compiles a page that drops its sidebar and header", async () => {
    const page = await compile(
      "---\nsidebar: false\nheader: false\n---\n# Body\n",
    );

    expect(page.frontmatter).toMatchObject({ sidebar: false, header: false });
  });

  it("rejects a non-boolean header naming the page file", async () => {
    await expect(
      compile("---\nheader: no thanks\n---\n# Body\n", "pages/a.md"),
    ).rejects.toThrow(
      /^Invalid front-matter in pages\/a\.md — header: expected a boolean, got "no thanks"$/,
    );
  });
});

describe("brand front-matter", () => {
  it("leaves brandCss empty when the page sets no brand", async () => {
    const page = await compile("# Body\n");

    expect(page.brandCss).toBe("");
    expect(page.code).toContain('export const brandCss = "";');
  });

  it("exports a stylesheet of only the keys the page sets", async () => {
    const page = await compile(
      '---\nbrand:\n  palette:\n    light: ["#1E40AF"]\n---\n# Body\n',
    );

    expect(page.brandCss).toBe(":root,\n.light {\n  --chart-1: #1e40af;\n}\n");
  });

  it("rejects a page colour under its floor on the project brand, naming the page file", async () => {
    const projectBrand = {
      colors: { primary: { light: "#154886", dark: "#60a5fa" } },
      palette: {},
      scale: {},
      fonts: {},
    };
    const markdown =
      '---\nbrand:\n  colors:\n    background: { light: "#3b5c99", dark: "#0a0a0a" }\n---\n# Body\n';

    const compiled = compilePage(markdown, "pages/a.md", {}, projectBrand);

    await expect(compiled).rejects.toThrow(
      "Invalid front-matter in pages/a.md — brand.colors.background.light: #3b5c99 against --primary #154886 measures 1.37:1",
    );
  });
});

describe("module source", () => {
  it("exports frontmatter, title and sqlBlocks alongside the default component", async () => {
    const page = await compile(
      "---\ntitle: Report\n---\n# Body\n\n```sql orders\nselect 1\n```\n",
    );

    expect(page.code).toContain("export default");
    expect(page.code).toContain(
      'export const frontmatter = {"title":"Report"};',
    );
    expect(page.code).toContain('export const title = "Report";');
    expect(page.code).toContain(
      'export const sqlBlocks = [{"name":"orders","sql":"select 1"}];',
    );
  });

  it("exports sqlTables alongside sqlBlocks", async () => {
    const page = await compile(
      "---\nsql:\n  orders: data/orders.csv\n---\n# Body\n\n```sql orders\nselect 1\n```\n",
    );

    expect(page.code).toContain(
      'export const sqlTables = {"orders":"data/orders.csv"};',
    );
  });

  it("produces a module that imports and exposes the same metadata", async () => {
    const page = await compile(
      "---\ntitle: Report\n---\n# Body\n\n```sql orders\nselect 1\n```\n",
    );

    const mod = await importCompiledModule(page.code);

    expect(typeof mod.default).toBe("function");
    expect(mod.frontmatter).toEqual(page.frontmatter);
    expect(mod.title).toBe(page.title);
    expect(mod.sqlBlocks).toEqual(page.sqlBlocks);
    expect(mod.sqlTables).toEqual(page.sqlTables);
    expect(mod.resolvedSqlTables).toEqual(page.resolvedSqlTables);
    expect(mod.layout).toEqual(page.layout);
    expect(mod.brandCss).toBe(page.brandCss);
  });

  it("exports layout alongside sqlTables", async () => {
    const page = await compile("---\npage_width: full\n---\n# Body\n");

    expect(page.code).toContain('export const layout = {"page_width":"full"};');
  });
});

describe("aggregate-only sql blocks", () => {
  it("marks a block consumed only by a Histogram and no visible fence", async () => {
    const page = await compile(
      '```sql delays\nselect delay from flights\n```\n\n<Histogram data="delays" value="delay" />\n',
    );

    expect(page.sqlBlocks).toEqual([
      { name: "delays", sql: "select delay from flights", aggregateOnly: true },
    ]);
  });

  it("keeps a block raw when another widget or a displayed fence reads it", async () => {
    const widget = await compile(
      '```sql delays\nselect delay from flights\n```\n\n<Histogram data="delays" value="delay" />\n<Table data="delays" />\n',
    );
    const displayed = await compile(
      '```sql delays display\nselect delay from flights\n```\n\n<Histogram data="delays" value="delay" />\n',
    );

    expect(widget.sqlBlocks[0]?.aggregateOnly).toBeUndefined();
    expect(displayed.sqlBlocks[0]?.aggregateOnly).toBeUndefined();
  });
});

describe("widget exports", () => {
  it("records an export attribute into exportedWidgets and strips it from the tag", async () => {
    const page = await compile(
      '```sql region_revenue\nselect 1\n```\n\n<BarChart data="region_revenue" x="region" y="revenue" export="revenue-by-region" />\n',
    );

    expect(page.exportedWidgets).toEqual([
      {
        name: "revenue-by-region",
        widget: "BarChart",
        props: { data: "region_revenue", x: "region", y: "revenue" },
      },
    ]);
    expect(page.code).not.toContain("revenue-by-region");
  });

  it("records no export for a widget without the attribute", async () => {
    const page = await compile('<BarChart data="q" x="a" y="b" />\n');

    expect(page.exportedWidgets).toEqual([]);
  });

  it("records two exports on one page, in tag order", async () => {
    const page = await compile(
      '```sql q\nselect 1\n```\n\n<BarChart data="q" x="a" y="b" export="first" />\n\n<BarChart data="q" x="b" y="a" export="second" />\n',
    );

    expect(page.exportedWidgets.map((widget) => widget.name)).toEqual([
      "first",
      "second",
    ]);
  });

  it("rejects an export on a tag that is not exportable", async () => {
    const failure = await compile('<BigValue data="q" export="big" />\n').catch(
      (error: unknown) => error,
    );

    expect(failure).toMatchObject({
      message: expect.stringContaining(
        'export="big" on <BigValue> — BigValue is not an exportable widget; expected one of: BarChart',
      ),
      line: 1,
      column: 20,
    });
  });

  it("rejects an export name outside lowercase kebab-case, at the attribute", async () => {
    const failure = await compile(
      '<BarChart data="q" export="Revenue_By_Region" />\n',
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining(
        'export="Revenue_By_Region" on <BarChart> — expected a lowercase kebab-case name (letters, digits, hyphens)',
      ),
      line: 1,
      column: 20,
    });
  });

  it("rejects a computed attribute on an exported widget, naming it", async () => {
    const failure = await compile(
      '<BarChart data="q" x="a" y="b" title={subtitle} export="chart" />\n',
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining(
        'title on exported <BarChart export="chart"> — expected a literal string; a computed value is not known at build',
      ),
      line: 1,
    });
  });

  it("rejects filters on an exported widget — the module has no filter coordinator", async () => {
    const failure = await compile(
      '<BarChart data="q" x="a" y="b" filters="region" export="chart" />\n',
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining(
        'export="chart" on <BarChart> — an exported widget cannot carry filters; remove filters or drop the export',
      ),
      line: 1,
    });
  });

  it("rejects select on an exported widget, same rule as filters", async () => {
    const failure = await compile(
      '<BarChart data="q" x="a" y="b" select="crossfilter" export="chart" />\n',
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining(
        'export="chart" on <BarChart> — an exported widget cannot carry filters; remove select or drop the export',
      ),
      line: 1,
    });
  });

  it("rejects a data naming no sql block on the page, naming the closest", async () => {
    const failure = await compile(
      '```sql region_revenue\nselect 1\n```\n\n<BarChart data="region_revenu" export="chart" />\n',
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining(
        'no sql block named "region_revenu" on this page (did you mean region_revenue?)',
      ),
      line: 5,
    });
  });

  it("rejects a duplicate export name, at the second tag", async () => {
    const failure = await compile(
      '```sql q\nselect 1\n```\n\n<BarChart data="q" x="a" y="b" export="same" />\n\n<BarChart data="q" x="b" y="a" export="same" />\n',
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining('Duplicate export name "same"'),
      line: 7,
    });
  });
});

describe("markdown constructs", () => {
  it("compiles gfm tables", async () => {
    const page = await compile("| a | b |\n| - | - |\n| 1 | 2 |\n");

    expect(page.code).toContain('"table"');
    expect(page.code).toContain('"td"');
  });

  it("compiles gfm strikethrough", async () => {
    const page = await compile("~~gone~~\n");

    expect(page.code).toContain('"del"');
  });

  it("compiles JSX widgets inside .md pages", async () => {
    const page = await compile('<BigValue data="orders"/>\n');

    expect(page.code).toContain("BigValue");
  });

  it("reports a body error at its line in the file, front-matter included", async () => {
    const markdown = "---\ntitle: T\n---\n\n# Hi\n\n<Callout\n";

    const failure = await compile(markdown).catch((error: unknown) => error);

    expect(failure).toMatchObject({ line: 8, column: 1 });
  });

  it("rejects a filter id reserved for the source editor at its line in the file", async () => {
    const markdown = '---\ntitle: T\n---\n\n<TextInput id="edit" />\n';

    const failure = await compile(markdown).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining('Reserved filter id "edit"'),
      line: 5,
      column: 12,
    });
  });

  it("rejects an unknown search method at its line in the file", async () => {
    const markdown =
      '---\ntitle: T\n---\n\n<Search id="q" column="region" method="regexp" />\n';

    const failure = await compile(markdown).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message: expect.stringContaining('Unknown method "regexp"'),
      line: 5,
      column: 32,
    });
  });

  it("rejects malformed mdx expressions", async () => {
    await expect(compile("broken {unclosed\n")).rejects.toThrow();
  });
});
