import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { selectValueCodec } from "./value-codec";

/**
 * The select codec is the only path between a filter's held value and a
 * shared URL, so a value must survive the round trip unchanged whatever it
 * holds — including a lone string that happens to read as JSON (`["a"]`) or
 * as an already-quoted value (`"West"`). The four empty forms collapse to
 * `undefined` on purpose, because an absent param is how a cleared filter is
 * spelled.
 */

const nonEmptyString = fc.string({ minLength: 1 }).filter((s) => s !== "");
const nonEmptyArray = fc.array(fc.string(), { minLength: 1 });

// fast-check's default string generator almost never writes `[`, `"` or a
// comma, so a suite over it alone would pass over the very collision this
// codec has: a string that reads as JSON. Every property below draws from
// both pools.
const jsonLookingString = fc.oneof(
  fc.constantFrom('["a"]', "[]", '["a","b"]', '"West"', "[", '"'),
  fc.string().map((inner) => `[${inner}]`),
  fc.string().map((inner) => `"${inner}"`),
);

const anyNonEmptyString = fc.oneof(nonEmptyString, jsonLookingString);

const roundTrip = (value: string | string[]) => {
  const raw = selectValueCodec.serialize(value);
  return raw === undefined ? undefined : selectValueCodec.deserialize(raw);
};

describe("selectValueCodec round-trip invariants", () => {
  it("returns every non-empty string unchanged", () => {
    fc.assert(
      fc.property(anyNonEmptyString, (value) => {
        expect(roundTrip(value)).toBe(value);
      }),
    );
  });

  it("returns every non-empty string array unchanged", () => {
    fc.assert(
      fc.property(nonEmptyArray, (value) => {
        expect(roundTrip(value)).toEqual(value);
      }),
    );
  });

  it("collapses exactly the four empty forms", () => {
    for (const empty of [undefined, "", []]) {
      expect(selectValueCodec.serialize(empty)).toBeUndefined();
    }
  });

  it("keeps a bare string raw so plain URLs stay readable", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9 _-]*$/).filter((s) => s !== ""),
        (value) => {
          expect(selectValueCodec.serialize(value)).toBe(value);
        },
      ),
    );
  });
});
