import { createProcessor } from "@mdx-js/mdx";
import fc from "fast-check";
import type { Root } from "mdast";
import type { MdxjsEsm } from "mdast-util-mdxjs-esm";
import { describe, expect, it } from "vitest";
import { boundNames } from "./mdx-esm-bindings.js";

/**
 * The reader's contract over arbitrary bindings: every form reports exactly
 * the name it declares, and a block of two forms reports exactly both — no
 * more (a name only mentioned is not a binding) and no less (a form the
 * reader forgot is a tag the page may no longer write).
 */

const processor = createProcessor({ format: "mdx" });

/** A PascalCase identifier: the shape a page tag has, and no reserved word. */
const tagName = fc.stringMatching(/^[A-Z][A-Za-z0-9]{0,10}$/);

/** One ESM form, as a function of the name it binds. */
const bindingForms: readonly ((name: string) => string)[] = [
  (name) => `import ${name} from './m.js'`,
  (name) => `import { ${name} } from './m.js'`,
  (name) => `import { Other as ${name} } from './m.js'`,
  (name) => `import * as ${name} from './m.js'`,
  (name) => `export const ${name} = 1`,
  (name) => `export const { a: ${name} } = kit`,
  (name) => `export const [${name}] = list`,
  (name) => `export function ${name}() {}`,
  (name) => `export class ${name} {}`,
];

/** A named default export, which one block can carry only once. */
const defaultForm = (name: string): string =>
  `export default function ${name}() {}`;

/** The one identifier the forms themselves write, so a generated name cannot collide with it. */
const WRITTEN_NAME = "Other";

const formIndex = fc.nat({ max: bindingForms.length - 1 });
const pairIndex = fc.nat({
  max: bindingForms.length * bindingForms.length - 1,
});

function esmOf(source: string): MdxjsEsm {
  const tree = processor.parse(source) as Root;
  const esm = tree.children.find((child) => child.type === "mdxjsEsm");
  if (esm === undefined) throw new Error(`no ESM block in ${source}`);
  return esm as MdxjsEsm;
}

/** The names one block binds, as the reader reports them. */
function tagsOf(block: string): string[] {
  return [...new Set(boundNames(esmOf(block)))].sort();
}

describe("boundNames over arbitrary bindings", () => {
  it("reports exactly the name one form declares", () => {
    fc.assert(
      fc.property(tagName, formIndex, (name, index) => {
        expect(tagsOf(bindingForms[index]!(name))).toEqual([name]);
      }),
      { numRuns: 300 },
    );
  });

  it("reports exactly the name a named default declaration declares", () => {
    fc.assert(
      fc.property(tagName, (name) => {
        expect(tagsOf(defaultForm(name))).toEqual([name]);
      }),
      { numRuns: 100 },
    );
  });

  it("reports exactly both names a block of two forms declares", () => {
    fc.assert(
      fc.property(tagName, tagName, pairIndex, (first, second, index) => {
        fc.pre(first !== second);
        fc.pre(first !== WRITTEN_NAME && second !== WRITTEN_NAME);
        const left = bindingForms[index % bindingForms.length]!(first);
        const right =
          bindingForms[Math.floor(index / bindingForms.length)]!(second);
        expect(tagsOf(`${left}\n${right}`)).toEqual([first, second].sort());
      }),
      { numRuns: 300 },
    );
  });

  it("reports no name for a name a block only mentions", () => {
    fc.assert(
      fc.property(tagName, (name) => {
        expect(tagsOf(`export * from './m.js' // ${name}\n`)).toEqual([]);
      }),
      { numRuns: 100 },
    );
  });
});
