import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { attributeValue } from "../../test/lib/mdx-attribute.js";
import { unboundIdentifier } from "./attribute-names.js";

/**
 * The reader's contract over arbitrary names: an identifier the page does not
 * bind is exactly the name it spells, a bound one is nothing — whichever
 * other names the page binds — and a string value is never a name.
 */

/** The words a JSX expression cannot spell: the page would not parse. */
const RESERVED = new Set([
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "package",
  "private",
  "protected",
  "public",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);

/** A name shaped like a block: lowercase start, no reserved word. */
const writableName = fc
  .stringMatching(/^[a-z]\w{0,9}$/)
  .filter((name) => !RESERVED.has(name));

/** A value that can sit unescaped inside a quoted attribute. */
const quotedText = fc.stringMatching(/^[\w ]{0,10}$/);

function read(source: string, bound: readonly string[]): string | undefined {
  return unboundIdentifier(attributeValue(source), new Set(bound));
}

describe("unboundIdentifier over arbitrary names", () => {
  it("yields exactly the name the page does not bind", () => {
    fc.assert(
      fc.property(writableName, (name) => {
        // Test fixture markdown for the attribute parser, not browser HTML.
        // nosemgrep: javascript.lang.security.html-in-template-string
        expect(read(`<Table data={${name}} />`, [])).toBe(name);
      }),
      { numRuns: 200 },
    );
  });

  it("yields nothing for the name the page binds", () => {
    fc.assert(
      fc.property(writableName, (name) => {
        // Test fixture markdown for the attribute parser, not browser HTML.
        // nosemgrep: javascript.lang.security.html-in-template-string
        expect(read(`<Table data={${name}} />`, [name])).toBeUndefined();
      }),
      { numRuns: 200 },
    );
  });

  it("yields the name whichever other names the page binds", () => {
    fc.assert(
      fc.property(
        writableName,
        fc.uniqueArray(writableName, { maxLength: 4 }),
        (name, others) => {
          fc.pre(!others.includes(name));
          // Test fixture markdown for the attribute parser, not browser HTML.
          // nosemgrep: javascript.lang.security.html-in-template-string
          expect(read(`<Table data={${name}} />`, others)).toBe(name);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("yields nothing for a string value, however it is written", () => {
    fc.assert(
      fc.property(quotedText, (text) => {
        // Test fixture markdown for the attribute parser, not browser HTML.
        // nosemgrep: javascript.lang.security.html-in-template-string
        expect(read(`<Table data="${text}" />`, [])).toBeUndefined();
        // Test fixture markdown for the attribute parser, not browser HTML.
        // nosemgrep: javascript.lang.security.html-in-template-string
        expect(read(`<Table data={"${text}"} />`, [])).toBeUndefined();
      }),
      { numRuns: 100 },
    );
  });
});
