import { createProcessor } from "@mdx-js/mdx";
import fc from "fast-check";
import type { Nodes, Root } from "mdast";
import { toString } from "mdast-util-to-string";
import { describe, expect, it } from "vitest";
import { walkNodes } from "../../test/lib/mdast-nodes.js";
import type { ComponentAttributes } from "./component-attribute-schema.js";
import {
  expandComponent,
  scopedBlockName,
  type ComponentCallSite,
} from "./component-expansion.js";

/**
 * Two rules hold for every component and every call site, not just the
 * fixtures: expansion leaves no attribute variable behind (a hole would reach
 * the browser as an unknown token), and a block it names can never take a name
 * a page wrote or another call site's.
 */

const processor = createProcessor({ format: "mdx" });

/** A page's own fence name: the grammar reserves `@` and `:`, so neither appears. */
const fenceName = fc
  .stringMatching(/^[a-z][a-z0-9_]{0,8}$/)
  .filter((name) => name !== "echo" && name !== "display");

const componentTag = fc.stringMatching(/^[A-Z][A-Za-z0-9]{0,7}$/);

const ordinal = fc.integer({ min: 1, max: 99 });

// A value is text substituted into SQL and into attributes, and the braces are
// the expression syntax rather than content: `{{` is excluded so the property
// states what expansion does, not what a hand-written token inside a value
// would do at run time.
const attributeValue = fc.oneof(
  fc.stringMatching(/^[A-Za-z0-9 '-]{0,12}$/),
  fc.integer(),
  fc.boolean(),
);

const attributeName = fc.stringMatching(/^[a-z][A-Za-z0-9]{0,8}$/);

function parse(source: string): Root {
  return processor.parse(source) as Root;
}

function callSite(
  tag: string,
  site: number,
  values: ComponentCallSite["values"] = {},
): ComponentCallSite {
  return {
    tag,
    ordinal: site,
    values,
    file: "components/KpiCard.md",
    fail: (message: string): never => {
      throw new Error(message);
    },
  };
}

function declarationsOf(name: string): ComponentAttributes {
  return { [name]: { type: "string", required: true } };
}

/** A body that reads one attribute through all three carriers it can reach. */
function bodyOf(name: string, block: string): Root {
  return parse(
    [
      `## {{$${name}}}`,
      "",
      // Test fixture markdown for the component expander, not browser HTML.
      // nosemgrep: javascript.lang.security.html-in-template-string
      `<BigValue value="{{$${name}}}" />`,
      "",
      "```sql " + block,
      `select {{$${name}}} as v from sales`,
      "```",
      "",
    ].join("\n"),
  );
}

/** A page that declares its own named blocks — the names expansion must avoid. */
function pageOf(names: readonly string[]): Root {
  return parse(
    names
      .map((name) => ["```sql " + name, "select 1", "```", ""].join("\n"))
      .join("\n"),
  );
}

/** Every string a carrier would hand to the renderer or the SQL engine. */
function carriersOf(tree: Root): string[] {
  const carriers: string[] = [];
  walkNodes(tree, (node) => {
    if (node.type === "code") carriers.push(String(node.value));
    if (node.type === "mdxTextExpression" || node.type === "mdxFlowExpression")
      carriers.push(String(node.value));
    for (const attribute of elementAttributes(node)) {
      if (typeof attribute.value === "string") carriers.push(attribute.value);
    }
  });
  return carriers;
}

/** The name of every sql fence in a tree, in document order. */
function blockNamesOf(tree: Root): string[] {
  const names: string[] = [];
  walkNodes(tree, (node) => {
    if (node.type !== "code" || node.lang !== "sql") return;
    const meta = String(node.meta ?? "").trim();
    if (meta) names.push(meta.split(/\s+/)[0]!);
  });
  return names;
}

function elementAttributes(node: Nodes): readonly { value?: unknown }[] {
  if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
    return [];
  return node.attributes;
}

describe("what a component's expansion guarantees", () => {
  it("leaves no attribute variable in a carrier", () => {
    fc.assert(
      fc.property(
        attributeName,
        attributeValue,
        fenceName,
        (name, value, block) => {
          const body = bodyOf(name, block);

          expandComponent(
            body,
            declarationsOf(name),
            callSite("KpiCard", 1, { [name]: value }),
          );

          for (const carrier of carriersOf(body)) {
            expect(carrier).not.toMatch(/\{\{\s*\$/);
          }
        },
      ),
    );
  });

  it("names no block the way the page wrote one", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fenceName, { maxLength: 4 }),
        fc.uniqueArray(fenceName, { maxLength: 4 }),
        componentTag,
        ordinal,
        (pageNames, localNames, tag, site) => {
          const page = pageOf(pageNames);
          const body = bodyOf("title", localNames[0] ?? "total");
          const component = parse(
            localNames
              .map((name) =>
                ["```sql " + name, "select 1", "```", ""].join("\n"),
              )
              .join("\n"),
          );

          expandComponent(component, {}, callSite(tag, site));
          expandComponent(
            body,
            declarationsOf("title"),
            callSite(tag, site, { title: "Q4" }),
          );

          const names = [...blockNamesOf(page), ...blockNamesOf(component)];
          expect(new Set(names).size).toBe(names.length);
          expect(blockNamesOf(page)).toEqual(pageNames);
        },
      ),
    );
  });

  it("gives two call sites of one component two sets of names", () => {
    fc.assert(
      fc.property(componentTag, fenceName, (tag, local) => {
        expect(scopedBlockName(tag, 1, local)).not.toBe(
          scopedBlockName(tag, 2, local),
        );
      }),
    );
  });
});

/**
 * Every name Object.prototype answers to, plus the names an author writes.
 * A declaration map and a call site's values are keyed by a name the author
 * chose, and JavaScript objects answer for `constructor` before anyone
 * declares it — so the property below states that a prototype's name reads
 * back only what was declared or passed, never the inherited property.
 */
const prototypeName = fc.constantFrom(
  ...Object.getOwnPropertyNames(Object.prototype),
);

const authoredName = fc.oneof(
  attributeName,
  prototypeName,
  fc.stringMatching(/^[A-Za-z_]\w{0,8}$/),
);

describe("an attribute name Object.prototype also has", () => {
  it("substitutes the value the call site passed, and nothing inherited", () => {
    fc.assert(
      fc.property(
        authoredName,
        fc.oneof(
          fc.stringMatching(/^[A-Za-z0-9 '-]{0,12}$/),
          fc.integer(),
          fc.boolean(),
        ),
        (name, value) => {
          const tree = parse(`## {{$${name}}}\n`);

          expandComponent(
            tree,
            declarationsOf(name),
            callSite("KpiCard", 1, { [name]: value }),
          );

          expect(toString(tree)).toBe(String(value));
        },
      ),
    );
  });

  it("is an undeclared name in the component file when nothing declares it", () => {
    fc.assert(
      fc.property(authoredName, (name) => {
        fc.pre(name !== "title");
        const tree = parse(`## {{$${name}}}\n`);

        expect(() =>
          expandComponent(
            tree,
            declarationsOf("title"),
            callSite("KpiCard", 1, { title: "Q4" }),
          ),
        ).toThrow(/names no attribute/);
      }),
    );
  });

  it("owes a value when declared and not passed, whatever the name", () => {
    fc.assert(
      fc.property(authoredName, (name) => {
        const tree = parse(`## {{$${name}}}\n`);

        expect(() =>
          expandComponent(tree, declarationsOf(name), callSite("KpiCard", 1)),
        ).toThrow(/has no value at this call site/);
      }),
    );
  });
});
