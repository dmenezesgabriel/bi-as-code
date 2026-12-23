import { compile, createProcessor } from "@mdx-js/mdx";
import type { Root } from "mdast";
import { toString } from "mdast-util-to-string";
import { describe, expect, it } from "vitest";
import type { Processor } from "unified";
import { VFile } from "vfile";
import { NO_QUERY_FILES } from "./query-files.js";
import { remarkIncludes } from "./remark-includes.js";
import { sourceOf } from "./source-tag.js";
import type { Includes, QueryFiles } from "./types.js";

/** Fragments held in memory, keyed by their path under `partials/`. */
function fakeIncludes(
  files: Record<string, string>,
  components: Record<string, string> = {},
): {
  includes: Includes;
  reads: string[];
} {
  const reads: string[] = [];
  const includes: Includes = {
    partials: {
      read: async (name) => {
        reads.push(name);
        return files[name];
      },
      list: async () => Object.keys(files),
    },
    components: {
      read: async (name) => components[name],
      list: async () => Object.keys(components),
    },
  };
  return { includes, reads };
}

/** The project's `queries/` directory, held in memory. */
function fakeQueryFiles(files: Record<string, string>): QueryFiles {
  if (Object.keys(files).length === 0) return NO_QUERY_FILES;
  return {
    read: async (name) => files[name],
    list: async () => Object.keys(files),
  };
}

/** The compiled module of a page body, and the fragment names it read. */
async function compileBody(
  markdown: string,
  files: Record<string, string>,
  components: Record<string, string> = {},
  queries: Record<string, string> = {},
): Promise<{ code: string; read: string[] }> {
  const { includes, reads } = fakeIncludes(files, components);
  const read: string[] = [];
  const code = String(
    await compile(markdown, {
      format: "mdx",
      remarkPlugins: [
        [remarkIncludes, includes, read, fakeQueryFiles(queries)],
      ],
    }),
  );
  return { code, read: reads.concat(read) };
}

/**
 * The spliced tree of a page body, before MDX turns it into JSX — the one
 * place a block element and a paragraph-wrapped one look different.
 */
async function spliceTree(
  markdown: string,
  files: Record<string, string>,
  components: Record<string, string> = {},
  queries: Record<string, string> = {},
): Promise<Root> {
  const processor = createProcessor({ format: "mdx" });
  const splice = remarkIncludes as unknown as (
    this: Processor,
    includes: Includes,
    read: string[],
    queryFiles: QueryFiles,
  ) => (tree: Root, file: VFile) => Promise<void>;
  const tree = processor.parse(markdown);
  await splice.call(
    processor as unknown as Processor,
    fakeIncludes(files, components).includes,
    [],
    fakeQueryFiles(queries),
  )(tree, new VFile({ path: "pages/a.md", value: markdown }));
  return tree;
}

describe("a fragment that is one tag", () => {
  it("splices it as a block element, not inside a paragraph", async () => {
    const tree = await spliceTree('<Partial file="/partials/note.md" />\n', {
      "note.md": "<Note>One sentence.</Note>\n",
    });

    expect(tree.children.map((child) => child.type)).toEqual([
      "mdxJsxFlowElement",
    ]);
    expect(tree.children[0]).toMatchObject({ name: "Note" });
  });

  it("keeps a paragraph of prose a paragraph", async () => {
    const tree = await spliceTree('<Partial file="/partials/note.md" />\n', {
      "note.md": "One sentence.\n",
    });

    expect(tree.children.map((child) => child.type)).toEqual(["paragraph"]);
  });
});

describe("a page including a partial", () => {
  it("renders the fragment's prose where the tag stood", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      {
        "note.md": "Every figure is sample data.",
      },
    );

    expect(code).toContain("Every figure is sample data.");
  });

  it("renders the fragment's markdown, not its source text", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      {
        "note.md": "## Reading guide\n\n- one\n- two\n",
      },
    );

    expect(code).toContain("Reading guide");
    expect(code).toContain("_components.h2");
  });

  it("includes a fragment from a subdirectory", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/sections/footer.mdx" />\n',
      { "sections/footer.mdx": "Footer from a subdirectory." },
    );

    expect(code).toContain("Footer from a subdirectory.");
  });

  it("includes a fragment the fragment itself includes", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/outer.md" />\n',
      {
        "outer.md": 'Outer.\n\n<Partial file="/partials/inner.md" />\n',
        "inner.md": "Inner.",
      },
    );

    expect(code).toContain("Outer.");
    expect(code).toContain("Inner.");
  });

  it("reads a fragment once however many times it is included", async () => {
    const { includes } = fakeIncludes({ "note.md": "Note." });
    const read: string[] = [];

    await compile(
      '<Partial file="/partials/note.md" />\n\n<Partial file="/partials/note.md" />\n',
      { format: "mdx", remarkPlugins: [[remarkIncludes, includes, read]] },
    );

    expect(read).toEqual(["partials/note.md"]);
  });

  it("includes a fragment written inside markdown markup", async () => {
    const { code } = await compileBody(
      '> <Partial file="/partials/note.md" />\n',
      { "note.md": "Quoted note." },
    );

    expect(code).toContain("Quoted note.");
  });
});

describe("a partial reference that names nothing", () => {
  it("fails naming the file looked for and the closest one that exists", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      { "notes.md": "Other." },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain(
      "Partial file partials/note.md not found",
    );
    expect(message(failure)).toContain("(did you mean /partials/notes.md?)");
  });

  it("fails a reference that does not start at partials/", async () => {
    const failure = await compileBody('<Partial file="note.md" />\n', {}).catch(
      (error: unknown) => error,
    );

    expect(message(failure)).toContain('file="note.md"');
    expect(message(failure)).toContain("/partials/<name>.md");
  });

  it("fails a tag with no file attribute", async () => {
    const failure = await compileBody("<Partial />\n", {}).catch(
      (error: unknown) => error,
    );

    expect(message(failure)).toContain("<Partial> has no file");
  });

  it("fails a file computed on the page", async () => {
    const failure = await compileBody("<Partial file={name} />\n", {
      "note.md": "Note.",
    }).catch((error: unknown) => error);

    expect(message(failure)).toContain("needs a literal file");
  });

  it("fails a tag carrying children", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md">extra</Partial>\n',
      { "note.md": "Note." },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("takes no children");
  });

  it("fails a front-matter block in the fragment, naming what it declares", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": "---\ntitle: Note\n---\nBody.\n" },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("partials/note.md");
    expect(message(failure)).toContain("title");
    expect(message(failure)).toContain("body content only");
  });

  it("fails a fragment that parses with a syntax error, naming the fragment", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": "A <Callout>\n" },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("partials/note.md");
  });
});

describe("partials that include each other", () => {
  it("fails a fragment that includes itself, naming the chain", async () => {
    const failure = await compileBody('<Partial file="/partials/a.md" />\n', {
      "a.md": 'A.\n\n<Partial file="/partials/a.md" />\n',
    }).catch((error: unknown) => error);

    expect(message(failure)).toContain("Circular include");
    expect(message(failure)).toContain("/partials/a.md → /partials/a.md");
  });

  it("fails a cycle through three fragments, naming every hop", async () => {
    const failure = await compileBody('<Partial file="/partials/a.md" />\n', {
      "a.md": 'A.\n\n<Partial file="/partials/b.md" />\n',
      "b.md": 'B.\n\n<Partial file="/partials/c.md" />\n',
      "c.md": 'C.\n\n<Partial file="/partials/a.md" />\n',
    }).catch((error: unknown) => error);

    expect(message(failure)).toContain(
      "/partials/a.md → /partials/b.md → /partials/c.md → /partials/a.md",
    );
  });
});

/** A KPI card: two declared attributes and a block of its own. */
const KPI_CARD = [
  "---",
  "attributes:",
  "  title:",
  "    type: string",
  "    required: true",
  "  value:",
  "    type: string",
  "---",
  "",
  "## {{$title}}",
  "",
  '<BigValue data="{{$value}}" />',
  "",
  "```sql total",
  "select sum(revenue) from sales",
  "```",
  "",
  '<BigValue data="total" value="revenue" />',
  "",
].join("\n");

describe("a page calling a project component", () => {
  it("renders the body where the tag stood, attributes filled in", async () => {
    const { code } = await compileBody(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      { "KpiCard.md": KPI_CARD },
    );

    expect(code).toContain("Revenue");
    expect(code).toContain("monthly_revenue");
  });

  it("registers the component's own block under this call site's name", async () => {
    const { code } = await compileBody(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      { "KpiCard.md": KPI_CARD },
    );

    expect(code).toContain("KpiCard@1:total");
  });

  it("gives two calls of one component two sets of blocks", async () => {
    const { code } = await compileBody(
      '<KpiCard title="West" value="west_total" />\n\n<KpiCard title="East" value="east_total" />\n',
      {},
      { "KpiCard.md": KPI_CARD },
    );

    expect(code).toContain("KpiCard@1:total");
    expect(code).toContain("KpiCard@2:total");
  });

  it("reports the component file among the files the page read", async () => {
    const { read } = await compileBody(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      { "KpiCard.md": KPI_CARD },
    );

    expect(read).toEqual(["components/KpiCard.md"]);
  });

  it("tags what it splices with the component's file", async () => {
    const tree = await spliceTree(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      { "KpiCard.md": KPI_CARD },
    );

    expect(tree.children.length).toBeGreaterThan(1);
    expect(tree.children.map((child) => sourceOf(child))).toEqual(
      tree.children.map(() => "components/KpiCard.md"),
    );
  });

  it("expands a component another component calls", async () => {
    const tree = await spliceTree(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      {
        "KpiCard.md": KPI_CARD.replace(
          "```sql total",
          "<Spark />\n\n```sql total",
        ),
        "Spark.md": "```sql spark\nselect 1\n```\n\nSpark body.\n",
      },
    );

    expect(fenceNames(tree)).toEqual(["Spark@1:spark", "KpiCard@1:total"]);
    expect(toString(tree)).toContain("Spark body.");
  });

  it("substitutes an attribute the component passes on to its own child", async () => {
    const tree = await spliceTree(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      {
        "KpiCard.md": KPI_CARD.replace(
          "```sql total",
          '<Spark label="{{$title}}" />\n\n```sql total',
        ),
        "Spark.md":
          "---\nattributes:\n  label:\n    type: string\n---\n\nLabel: {{$label}}\n",
      },
    );

    expect(toString(tree)).toContain("Label: Revenue");
  });

  it("shows the compile error a broken body raises, naming the component", async () => {
    const failure = await compileBody(
      '<KpiCard title="Revenue" value="monthly_revenue" />\n',
      {},
      { "KpiCard.md": KPI_CARD.replace("{{$title}}", "{{$titel}}") },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("components/KpiCard.md");
    expect(message(failure)).toContain("{{$titel}}");
  });

  it("fails a page in a project whose component file is broken", async () => {
    const failure = await compileBody(
      "Plain page.\n",
      {},
      {
        "kpi_card.md": "---\n",
      },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("components/kpi_card.md");
  });

  it("fails a component tag carrying children", async () => {
    const failure = await compileBody(
      '<KpiCard title="Revenue" value="monthly_revenue">extra</KpiCard>\n',
      {},
      { "KpiCard.md": KPI_CARD },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("takes no children");
  });
});

describe("a component and a partial that include each other", () => {
  it("fails the page, naming every hop across the two kinds", async () => {
    const failure = await compileBody(
      "<KpiCard />\n",
      { "note.md": "Note.\n\n<KpiCard />\n" },
      { "KpiCard.md": 'Card.\n\n<Partial file="/partials/note.md" />\n' },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain(
      "Circular include: /components/KpiCard.md → /partials/note.md → /components/KpiCard.md",
    );
  });
});

/** The name of every named sql fence in a spliced tree, in document order. */
function fenceNames(tree: Root): string[] {
  const names: string[] = [];
  const walk = (node: {
    [key: string]: unknown;
    children?: unknown[];
  }): void => {
    if (node.type === "code" && node.lang === "sql") {
      const meta = String(node.meta ?? "").trim();
      if (meta) names.push(meta.split(/\s+/)[0]!);
    }
    for (const child of (node.children ?? []) as (typeof node)[]) walk(child);
  };
  walk(tree as unknown as { [key: string]: unknown });
  return names;
}

function message(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

/** A component declaring one attribute of each enforced type, plus options. */
const SCORE_CARD = [
  "---",
  "attributes:",
  "  label:",
  "    type: string",
  "    required: true",
  "  score:",
  "    type: number",
  "  live:",
  "    type: boolean",
  "  trend:",
  "    type: string",
  "    options: [up, down]",
  "  data:",
  "    type: query",
  "---",
  "",
  "## {{$label}}",
  "",
  '<BigValue data="{{$data}}" column="total" />',
  "",
].join("\n");

/** The failure a page compiles to, so a test can read its message and place. */
async function failureOf(
  markdown: string,
  components: Record<string, string> = { "KpiCard.md": SCORE_CARD },
  queries: Record<string, string> = {},
  files: Record<string, string> = {},
): Promise<Error & { line?: number; column?: number }> {
  return compileBody(markdown, files, components, queries).then(
    () => {
      throw new Error(`expected ${markdown} to fail the compile`);
    },
    (error: unknown) => error as Error & { line?: number; column?: number },
  );
}

describe("a call site the component cannot accept", () => {
  it("names an unknown attribute and its closest declared one, at the attribute", async () => {
    const failure = await failureOf('<KpiCard label="Q4" scor="3" />\n');

    expect(message(failure)).toContain(
      '<KpiCard> has no attribute "scor" — it declares label, score, live, trend, data (did you mean score?)',
    );
    expect(message(failure)).toContain("components/KpiCard.md");
    expect(failure).toMatchObject({ line: 1, column: 21 });
  });

  it("asks for a required attribute at the tag", async () => {
    const failure = await failureOf("<KpiCard />\n");

    expect(message(failure)).toContain(
      '<KpiCard> needs "label" — it is required',
    );
    expect(failure).toMatchObject({ line: 1, column: 1 });
  });

  it("rejects a value the declared type does not hold", async () => {
    const failure = await failureOf('<KpiCard label="Q4" score="many" />\n');

    expect(message(failure)).toContain(
      'score="many" on <KpiCard> — expected a number',
    );
  });

  it("rejects a value outside the declared options", async () => {
    const failure = await failureOf('<KpiCard label="Q4" trend="flat" />\n');

    expect(message(failure)).toContain(
      'trend="flat" on <KpiCard> — expected one of up, down',
    );
  });

  it("rejects a value computed on the page", async () => {
    const failure = await failureOf("<KpiCard label={region} />\n");

    expect(message(failure)).toContain(
      "label on <KpiCard> — expected a literal",
    );
  });

  it("names the component file a nested call site broke", async () => {
    const failure = await failureOf(
      '<KpiCard label="Q4" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      {
        "KpiCard.md": SCORE_CARD.replace(
          "## {{$label}}",
          '<Spark tone="loud" />\n\n## {{$label}}',
        ),
        "Spark.md": "Spark body.\n",
      },
    );

    expect(message(failure)).toContain(
      '<Spark> has no attribute "tone" — it declares ',
    );
    expect(message(failure)).toContain("components/Spark.md");
    expect(message(failure)).toContain("in components/KpiCard.md");
  });
});

describe("a tag no page tag list holds", () => {
  it("fails it at the tag, suggesting the component the page may have meant", async () => {
    const failure = await failureOf('# Hi\n\n<KpiKard label="Q4" />\n');

    expect(message(failure)).toContain(
      "<KpiKard>: unknown page tag, expected a built-in tag or a component file in components/ (did you mean KpiCard?)",
    );
    expect(failure).toMatchObject({ line: 3, column: 1 });
  });

  it("suggests a built-in tag as readily as a component", async () => {
    const failure = await failureOf(
      '<BigValu data="totals" column="total" />\n',
    );

    expect(message(failure)).toContain("<BigValu>: unknown page tag");
    expect(message(failure)).toContain("(did you mean BigValue?)");
  });

  it("fails a tag written inside prose", async () => {
    const failure = await failureOf("A <KpiKard /> in a sentence.\n");

    expect(message(failure)).toContain("<KpiKard>: unknown page tag");
  });

  it("fails a tag a component's body writes, naming that file", async () => {
    const failure = await failureOf(
      '<KpiCard label="Q4" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      {
        "KpiCard.md": SCORE_CARD.replace(
          "## {{$label}}",
          "<KpiKard />\n\n## {{$label}}",
        ),
      },
    );

    expect(message(failure)).toContain("<KpiKard>: unknown page tag");
    expect(message(failure)).toContain("in components/KpiCard.md");
  });

  it("fails a tag a partial writes, naming the fragment", async () => {
    const failure = await failureOf(
      '<Partial file="/partials/note.md" />\n',
      {},
      {},
      { "note.md": "Note.\n\n<KpiKard />\n" },
    );

    expect(message(failure)).toContain("<KpiKard>: unknown page tag");
    expect(message(failure)).toContain("in partials/note.md");
  });

  it("leaves every built-in tag, Partial and a registered component alone", async () => {
    const { code } = await compileBody(
      '<BigValue data="totals" column="total" />\n\n<Partial file="/partials/note.md" />\n\n<KpiCard label="Q4" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      { "note.md": "<Note>Fine.</Note>\n" },
      { "KpiCard.md": SCORE_CARD },
    );

    expect(code).toContain("Q4");
  });
});

describe("a tag the page binds in its own ESM", () => {
  it("leaves a name the page declares with export const alone", async () => {
    const { code } = await compileBody(
      "export const Badge = () => <b>new</b>\n\n# Hi\n\n<Badge />\n",
      {},
    );

    expect(code).toContain("export const Badge");
  });

  it("leaves a name the page imports alone", async () => {
    const { code } = await compileBody(
      "import Chart from './Chart.jsx'\n\n<Chart />\n",
      {},
    );

    expect(code).toContain("from './Chart.jsx'");
  });

  it("leaves a name the page declares after the tag alone", async () => {
    // MDX hoists an ESM block, so position on the page is not what binds it.
    const { code } = await compileBody(
      "# Hi\n\n<Badge />\n\nexport const Badge = () => <b>new</b>\n",
      {},
    );

    expect(code).toContain("export const Badge");
  });

  it("leaves every binding form alone", async () => {
    const { code } = await compileBody(
      [
        "import Chart from './Chart.jsx'",
        "import * as kit from './kit.js'",
        "import { Spark as Flame } from './Spark.jsx'",
        "export function Panel() { return <b>p</b> }",
        "export class Gauge {}",
        "export const { Dial } = kit",
        "export default function NotFound() {}",
        "",
        "<Chart />",
        "<Flame />",
        "<Panel />",
        "<Gauge />",
        "<Dial />",
        "<NotFound />",
        "",
      ].join("\n"),
      {},
    );

    expect(code).toContain("export class Gauge");
    // MDX owns the default export for the page itself, so the name is read
    // from the declaration, not asserted in the emitted module.
    expect(code).toContain("NotFound");
  });

  it("suggests the page's own name for a typo of it", async () => {
    const failure = await failureOf(
      "export const Badge = () => <b>new</b>\n\n<Badgee />\n",
      {},
    );

    expect(message(failure)).toContain("<Badgee>: unknown page tag");
    expect(message(failure)).toContain("(did you mean Badge?)");
  });

  it("leaves a page that binds a built-in's name alone", async () => {
    // MDX resolves a module-scope name before the components map, so the page
    // shadows the built-in here; the compile has nothing to refuse.
    const { code } = await compileBody(
      "export const Table = () => <b>mine</b>\n\n<Table />\n",
      {},
    );

    expect(code).toContain("export const Table");
  });

  it("expands the project's component when a page binds its name too", async () => {
    const { code } = await compileBody(
      'export const KpiCard = () => <b>mine</b>\n\n<KpiCard label="Q4" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      {},
      { "KpiCard.md": SCORE_CARD },
    );

    expect(code).toContain("Q4");
    expect(code).toContain("total");
    // The page's own function stays a dead module-scope binding: registration
    // is the tag, so the component's body is what the tag renders.
    expect(code).not.toMatch(/_jsx\(KpiCard/);
  });

  it("leaves a name a partial declares alone", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/badge.md" />\n\n<Badge />\n',
      { "badge.md": "export const Badge = () => <b>from a fragment</b>\n" },
    );

    expect(code).toContain("from a fragment");
  });

  it("leaves a name a component's body declares alone", async () => {
    const { code } = await compileBody(
      '<KpiCard label="Q4" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      {},
      {
        "KpiCard.md": SCORE_CARD.replace(
          "## {{$label}}",
          "export const Spark = () => <b>spark</b>\n\n<Spark />\n\n## {{$label}}",
        ),
      },
    );

    expect(code).toContain("spark");
  });
});

describe("a query attribute a call site passes", () => {
  it("accepts a fence the page declares after the tag", async () => {
    const { code } = await compileBody(
      '<KpiCard label="Q4" data="totals" />\n\n```sql totals\nselect 1\n```\n',
      {},
      { "KpiCard.md": SCORE_CARD },
    );

    expect(code).toContain("totals");
  });

  it("accepts a fence a partial contributes", async () => {
    const { code } = await compileBody(
      '<KpiCard label="Q4" data="totals" />\n\n<Partial file="/partials/q.md" />\n',
      { "q.md": "```sql totals\nselect 1\n```\n" },
      { "KpiCard.md": SCORE_CARD },
    );

    expect(code).toContain("totals");
  });

  it("accepts a query file the project ships", async () => {
    const { code } = await compileBody(
      '<KpiCard label="Q4" data="/queries/sales/totals" />\n',
      {},
      { "KpiCard.md": SCORE_CARD },
      { "sales/totals.sql": "select 1\n" },
    );

    expect(code).toContain("/queries/sales/totals");
  });

  it("names no block and no file, with the closest of either", async () => {
    const failure = await failureOf(
      '<KpiCard label="Q4" data="total" />\n\n```sql totals\nselect 1\n```\n',
      { "KpiCard.md": SCORE_CARD },
      { "sales/totals.sql": "select 1\n" },
    );

    expect(message(failure)).toContain(
      'data="total" on <KpiCard> — names no sql block on this page and no /queries/ file (did you mean totals?)',
    );
    expect(failure).toMatchObject({ line: 1, column: 21 });
  });

  it("names a query file the project does not ship, with the closest one", async () => {
    const failure = await failureOf(
      '<KpiCard label="Q4" data="/queries/sales/total" />\n',
      { "KpiCard.md": SCORE_CARD },
      { "sales/totals.sql": "select 1\n" },
    );

    expect(message(failure)).toContain('data="/queries/sales/total"');
    expect(message(failure)).toContain("did you mean /queries/sales/totals?");
  });

  it("says when the value is the component's own default", async () => {
    const failure = await failureOf('<KpiCard label="Q4" />\n', {
      "KpiCard.md": SCORE_CARD.replace(
        "  data:\n    type: query\n",
        "  data:\n    type: query\n    default: gone\n",
      ),
    });

    expect(message(failure)).toContain("the value is the default");
    expect(message(failure)).toContain('data="gone"');
  });
});
