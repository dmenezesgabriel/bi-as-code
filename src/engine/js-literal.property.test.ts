import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { jsLiteral } from "./js-literal.js";

/**
 * Generated modules carry page titles, file names and front matter, all of it
 * author text. The writer has to do two things at once: keep the value
 * exactly (a literal parses back to the string it was given) and keep the
 * source inert (`<` and the two line separators escaped, so an inlined
 * `</script>` or a pre-ES2019 line break cannot end the literal).
 */

const adversarial = fc.oneof(
  fc.string(),
  fc.constantFrom(
    "</script>",
    "a\u2028b",
    "a\u2029b",
    '"quoted"',
    "back\\slash",
    "\u0000null",
    "ünïcode",
    "<>&",
  ),
  fc.array(fc.string(), { maxLength: 4 }),
  fc.dictionary(fc.string(), fc.string(), { maxKeys: 4 }),
);

describe("jsLiteral invariants", () => {
  it("parses back to the value it was given", () => {
    fc.assert(
      fc.property(adversarial, (value) => {
        expect(JSON.parse(jsLiteral(value))).toEqual(value);
      }),
    );
  });

  it("emits no raw <, > or line separator", () => {
    fc.assert(
      fc.property(adversarial, (value) => {
        const literal = jsLiteral(value);
        expect(literal).not.toMatch(/[<>\u2028\u2029]/);
      }),
    );
  });

  it("escapes the four characters explicitly", () => {
    expect(jsLiteral("</script>")).toBe('"\\u003c/script\\u003e"');
    expect(jsLiteral("\u2028")).toBe('"\\u2028"');
    expect(jsLiteral("\u2029")).toBe('"\\u2029"');
  });
});
