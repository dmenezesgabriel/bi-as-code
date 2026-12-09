import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { interpolateQuery } from "./interpolate";
import type { InterpolationContext } from "./interpolate";

/**
 * Every token a page can write reaches two plain objects — the URL params and
 * the page's named blocks. A token spelled like an `Object.prototype` member
 * must resolve through the same rules as any other missing name: an unknown
 * token is an error, never a prototype function spliced into SQL or called as
 * a subquery. The generator draws from the prototype names on purpose, plus
 * dotted and file-looking names, and never contains braces.
 */

const PROTOTYPE_NAMES = [
  "toString",
  "constructor",
  "__proto__",
  "hasOwnProperty",
  "valueOf",
  "isPrototypeOf",
  "propertyIsEnumerable",
  "toLocaleString",
] as const;

const ownName = fc
  .tuple(
    fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz_".split("")),
    fc.array(
      fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789_.$-".split("")),
      { maxLength: 8 },
    ),
  )
  .map(([head, tail]) => `${head}${tail.join("")}`);

const tokenName = fc.oneof(fc.constantFrom(...PROTOTYPE_NAMES), ownName);

const context = (
  overrides: Partial<InterpolationContext>,
): InterpolationContext => ({
  params: {},
  queries: {},
  ...overrides,
});

describe("interpolateQuery token invariants", () => {
  it("never throws for any token name against empty params and queries", () => {
    fc.assert(
      fc.property(tokenName, (name) => {
        expect(() =>
          interpolateQuery(`select {{${name}}}`, context({})),
        ).not.toThrow();
      }),
    );
  });

  it("reports a prototype name as an unknown block, never a crash", () => {
    fc.assert(
      fc.property(fc.constantFrom(...PROTOTYPE_NAMES), (name) => {
        const result = interpolateQuery(`select {{${name}}}`, context({}));
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain(`{{${name}}}`);
        expect(result.sql).toBe("select ");
      }),
    );
  });

  it("binds null for a params name the page does not hold, prototype or not", () => {
    fc.assert(
      fc.property(tokenName, (name) => {
        const result = interpolateQuery(
          `select {{params.${name}}}`,
          context({}),
        );
        expect(result.errors).toEqual([]);
        expect(result.sql).toBe("select ?");
        expect(result.params).toEqual([null]);
      }),
    );
  });

  it("still binds an own params value and inlines an own block", () => {
    fc.assert(
      fc.property(
        ownName.filter((name) => !PROTOTYPE_NAMES.includes(name as never)),
        fc.string({ maxLength: 12 }),
        (name, value) => {
          const bound = interpolateQuery(
            `select {{params.${name}}}`,
            context({ params: { [name]: value } }),
          );
          expect(bound.params).toEqual([value]);

          const inlined = interpolateQuery(
            `select * from {{${name}}}`,
            context({ queries: { [name]: "select 1" } }),
          );
          expect(inlined.errors).toEqual([]);
          expect(inlined.sql).toContain("(select 1)");
        },
      ),
    );
  });
});
