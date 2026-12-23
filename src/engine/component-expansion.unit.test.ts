import { createProcessor } from "@mdx-js/mdx";
import type { Root } from "mdast";
import { toString } from "mdast-util-to-string";
import { walkNodes } from "../../test/lib/mdast-nodes.js";
import { describe, expect, it } from "vitest";
import type { ComponentAttributes } from "./component-attribute-schema.js";
import {
  expandComponent,
  scopedBlockName,
  type ComponentCallSite,
} from "./component-expansion.js";

const processor = createProcessor({ format: "mdx" });

/** A component body as the include stage parses it, front matter already stripped. */
function body(source: string): Root {
  return processor.parse(source) as Root;
}

/** The attributes the fixture component declares, one of every enforced type. */
const DECLARED: ComponentAttributes = {
  title: { type: "string", required: true },
  value: { type: "string", required: false },
  table: { type: "query", required: false },
  period: { type: "string", required: false, default: "YTD" },
  live: { type: "boolean", required: false },
};

/** A call site on a page: what it passed, and how its failure reaches the author. */
function callSite(
  overrides: Partial<ComponentCallSite> = {},
): ComponentCallSite {
  return {
    tag: "KpiCard",
    ordinal: 1,
    values: {},
    file: "components/KpiCard.md",
    fail: (message: string): never => {
      throw new Error(message);
    },
    ...overrides,
  };
}

/** Expands one body at one call site, failing the way the compile does. */
function expanded(
  source: string,
  site: Partial<ComponentCallSite> = {},
  declared: ComponentAttributes = DECLARED,
): Root {
  const tree = body(source);
  expandComponent(tree, declared, callSite(site));
  return tree;
}

/** Every sql fence in a tree, as the page registry will read it. */
function fences(tree: Root): { meta: string | undefined; value: string }[] {
  const found: { meta: string | undefined; value: string }[] = [];
  walkNodes(tree, (node) => {
    if (node.type === "code" && node.lang === "sql") {
      found.push({ meta: node.meta ?? undefined, value: node.value });
    }
  });
  return found;
}

/** Every string attribute named `name` in a tree, in document order. */
function attributeValues(tree: Root, name: string): (string | null)[] {
  const found: (string | null)[] = [];
  walkNodes(tree, (node) => {
    if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
      return;
    for (const attribute of node.attributes) {
      if (attribute.type !== "mdxJsxAttribute") continue;
      if (attribute.name !== name) continue;
      found.push(typeof attribute.value === "string" ? attribute.value : null);
    }
  });
  return found;
}

describe("an attribute a component body reads", () => {
  it("replaces it in body text", () => {
    const tree = expanded("## {{$title}}\n", { values: { title: "Q4" } });

    expect(toString(tree)).toContain("Q4");
    expect(toString(tree)).not.toContain("$title");
  });

  it("replaces it however the spaces inside the braces were written", () => {
    const tree = expanded("## {{ $title }}\n", { values: { title: "Q4" } });

    expect(toString(tree)).toContain("Q4");
  });

  it("replaces it in a widget's string attribute", () => {
    const tree = expanded('<BigValue value="{{$value}}" />\n', {
      values: { value: "total" },
    });

    expect(attributeValues(tree, "value")).toEqual(["total"]);
  });

  it("replaces it inside a larger attribute string", () => {
    const tree = expanded('<BigValue title="Total {{$period}}" />\n');

    expect(attributeValues(tree, "title")).toEqual(["Total YTD"]);
  });

  it("replaces it in a sql fence", () => {
    const tree = expanded("```sql rows\nselect * from {{$table}}\n```\n", {
      values: { table: "orders" },
    });

    expect(fences(tree)[0]?.value).toBe("select * from orders");
  });

  it("takes the declared default when the call site omits it", () => {
    const tree = expanded("## {{$period}}\n", { values: {} });

    expect(toString(tree)).toContain("YTD");
  });

  it("writes a boolean as true or false", () => {
    const tree = expanded('<BigValue title="{{$live}}" />\n', {
      values: { live: false },
    });

    expect(attributeValues(tree, "title")).toEqual(["false"]);
  });

  it("replaces a whole wrapped expression, in flow and in prose", () => {
    const tree = expanded("{{$title}}\n\n*{{$value}}*\n", {
      values: { title: "Q4", value: "revenue" },
    });

    expect(toString(tree)).toContain("Q4");
    expect(toString(tree)).toContain("revenue");
  });

  it("leaves the engine's own bindings for the browser", () => {
    const tree = expanded(
      "```sql rows\nselect {{$translations.revenue}} as label from {{params.year}}\n```\n",
    );

    expect(fences(tree)[0]?.value).toBe(
      "select {{$translations.revenue}} as label from {{params.year}}",
    );
  });

  it("leaves an expression that is no attribute variable alone", () => {
    const tree = expanded("Total: {count}\n", { values: {} });

    expect(expressionValues(tree)).toEqual(["count"]);
  });
});

/** Every JSX expression the body still holds, as written. */
function expressionValues(tree: Root): string[] {
  const found: string[] = [];
  walkNodes(tree, (node) => {
    if (node.type === "mdxTextExpression" || node.type === "mdxFlowExpression")
      found.push(node.value);
  });
  return found;
}

describe("an attribute variable nothing provides", () => {
  it("fails at the component file, naming the closest declared attribute", () => {
    const failure = capture(() => expanded("## {{$titel}}\n", { values: {} }));

    expect(message(failure)).toContain("components/KpiCard.md");
    expect(message(failure)).toContain("{{$titel}}");
    expect(message(failure)).toContain("did you mean title?");
  });

  it("fails at the call site when the body reads an attribute it omits", () => {
    const failure = capture(() =>
      expanded("## {{$value}}\n", { values: { title: "Q4" } }),
    );

    expect(message(failure)).toContain("{{$value}}");
    expect(message(failure)).toContain("<KpiCard>");
    expect(message(failure)).toContain('expected value="…"');
  });

  it("fails a variable written with no name", () => {
    const failure = capture(() => expanded("## {{$}}\n", { values: {} }));

    expect(message(failure)).toContain("{{$}}");
  });
});

describe("a component's own sql blocks", () => {
  it("are named for the call site, so two calls cannot collide", () => {
    const tree = expanded("```sql total\nselect 1\n```\n", { ordinal: 2 });

    expect(fences(tree)[0]?.meta).toBe("KpiCard@2:total");
  });

  it("keep their display flags", () => {
    const tree = expanded("```sql total echo display\nselect 1\n```\n");

    expect(fences(tree)[0]?.meta).toBe("KpiCard@1:total echo display");
  });

  it("takes over the data= attribute that names one of them", () => {
    const tree = expanded(
      '```sql total\nselect 1\n```\n\n<BigValue data="total" value="revenue" />\n',
      { ordinal: 3 },
    );

    expect(attributeValues(tree, "data")).toEqual(["KpiCard@3:total"]);
  });

  it("takes over a {{ name }} reference between them", () => {
    const tree = expanded(
      "```sql total\nselect 1\n```\n\n```sql rows\nselect * from {{ total }}\n```\n",
      { ordinal: 2 },
    );

    expect(fences(tree)[1]?.value).toBe("select * from {{ KpiCard@2:total }}");
  });

  it("leaves a column and a page query of another name untouched", () => {
    const tree = expanded(
      '```sql total\nselect total from sales\n```\n\n<BigValue data="monthly_revenue" />\n',
      { values: {} },
    );

    expect(fences(tree)[0]?.value).toBe("select total from sales");
    expect(attributeValues(tree, "data")).toEqual(["monthly_revenue"]);
  });

  it("leaves a data= that names a block of another component alone", () => {
    const tree = expanded('<BigValue data="totals" />\n');

    expect(attributeValues(tree, "data")).toEqual(["totals"]);
  });
});

describe("the name a call site gives a block", () => {
  it("reads as the tag, the call site's ordinal and the block", () => {
    expect(scopedBlockName("KpiCard", 2, "total")).toBe("KpiCard@2:total");
  });
});

function capture(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

function message(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
