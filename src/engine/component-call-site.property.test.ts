import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  declaredAttribute,
  type ComponentAttributes,
} from "./component-attribute-schema.js";
import {
  planCallSite,
  queryFaults,
  type WrittenAttribute,
} from "./component-call-site.js";

/**
 * The rules that hold for every component and every call site, not just the
 * fixtures: a plan the compile accepts is one it can expand — every value is
 * declared, typed and within its options, every required attribute is
 * supplied, and a `query` value is listed for the page to resolve. Anything
 * else is a fault, and a fault that points at an attribute points at one the
 * page wrote.
 */

const name = fc.stringMatching(/^[a-z][A-Za-z0-9]{0,6}$/);
const type = fc.constantFrom("string", "number", "boolean", "query");
const text = fc.oneof(
  fc.stringMatching(/^[A-Za-z0-9 '-]{0,6}$/),
  fc.integer().map(String),
  fc.constantFrom("true", "false", "", "abc", "1.5", "/queries/totals"),
);

/** A component's declarations, keyed by distinct names. */
const declarations: fc.Arbitrary<ComponentAttributes> = fc
  .uniqueArray(fc.tuple(name, type, fc.boolean()), {
    maxLength: 4,
    selector: ([attribute]) => attribute,
  })
  .map((entries) =>
    Object.fromEntries(
      entries.map(([attribute, declaredType, required]) => [
        attribute,
        { type: declaredType, required },
      ]),
    ),
  );

/** One written attribute per entry, plus names nothing declares. */
function writtenFrom(
  names: readonly string[],
): fc.Arbitrary<readonly WrittenAttribute[]> {
  const anyName = fc.constantFrom(...names, "undeclared", "constructor");
  const value = fc.oneof(
    fc.record({ kind: fc.constant("literal" as const), text }),
    fc.constant({ kind: "bare" as const }),
    fc.constant({ kind: "computed" as const }),
    fc.constant({ kind: "spread" as const }),
  );
  return fc.array(fc.tuple(anyName, value), { maxLength: 4 }).map((entries) =>
    entries.map(([attribute, written]) => ({
      name: attribute,
      value: written,
    })),
  );
}

/** A declaration set and a call site written against it. */
const callSites = declarations.chain((declared) =>
  fc.tuple(fc.constant(declared), writtenFrom(Object.keys(declared))),
);

describe("what a call site's plan guarantees", () => {
  it("accepts only values it can expand", () => {
    fc.assert(
      fc.property(callSites, ([declared, written]) => {
        const plan = planCallSite("KpiCard", declared, written);
        if (plan.faults.length > 0) return;

        for (const [attribute, value] of Object.entries(plan.values)) {
          const declaration = declaredAttribute(declared, attribute);
          expect(declaration).toBeDefined();
          if (declaration === undefined) return;
          expect(valueMatches(declaration, value)).toBe(true);
        }
        for (const [attribute, declaration] of Object.entries(declared)) {
          if (!declaration.required) continue;
          expect(Object.hasOwn(plan.values, attribute)).toBe(true);
        }
        expect(plan.queries.map((query) => query.name)).toEqual(
          Object.entries(declared)
            .filter(([, declaration]) => declaration.type === "query")
            .map(([attribute]) => attribute)
            .filter((attribute) => Object.hasOwn(plan.values, attribute)),
        );
      }),
    );
  });

  it("never lets an undeclared name reach the values", () => {
    fc.assert(
      fc.property(callSites, ([declared, written]) => {
        const plan = planCallSite("KpiCard", declared, written);

        written.forEach((attribute, at) => {
          if (attribute.name === undefined) return;
          if (declaredAttribute(declared, attribute.name) !== undefined) return;
          expect(Object.hasOwn(plan.values, attribute.name)).toBe(false);
          expect(plan.faults.some((fault) => fault.at === at)).toBe(true);
        });
      }),
    );
  });

  it("faults a computed value or a spread at the attribute that wrote it", () => {
    fc.assert(
      fc.property(callSites, ([declared, written]) => {
        const plan = planCallSite("KpiCard", declared, written);

        written.forEach((attribute, at) => {
          if (
            attribute.value.kind !== "computed" &&
            attribute.value.kind !== "spread"
          )
            return;
          expect(plan.faults.some((fault) => fault.at === at)).toBe(true);
        });
      }),
    );
  });

  it("points every located fault at an attribute the page wrote", () => {
    fc.assert(
      fc.property(callSites, ([declared, written]) => {
        for (const fault of planCallSite("KpiCard", declared, written).faults) {
          if (fault.at === undefined) continue;
          expect(fault.at).toBeGreaterThanOrEqual(0);
          expect(fault.at).toBeLessThan(written.length);
        }
      }),
    );
  });

  it("collects a query value only for a declared query attribute", () => {
    fc.assert(
      fc.property(callSites, ([declared, written]) => {
        for (const query of planCallSite("KpiCard", declared, written)
          .queries) {
          expect(declaredAttribute(declared, query.name)?.type).toBe("query");
        }
      }),
    );
  });

  it("accepts a query only when the page has it, and never in a fault-free plan", () => {
    fc.assert(
      fc.property(callSites, ([declared, written]) => {
        const plan = planCallSite("KpiCard", declared, written);
        const names = { blocks: ["totals"], files: ["/queries/sales/totals"] };
        const faulted = queryFaults("KpiCard", plan.queries, names);

        expect(faulted).toHaveLength(
          plan.queries.filter(
            (query) =>
              query.value !== "totals" &&
              query.value !== "/queries/sales/totals",
          ).length,
        );
      }),
    );
  });
});

/** Whether a planned value satisfies its declaration's type and options. */
function valueMatches(
  declaration: NonNullable<ReturnType<typeof declaredAttribute>>,
  value: unknown,
): boolean {
  if (declaration.type === "boolean") return typeof value === "boolean";
  if (typeof value !== "string") return false;
  if (declaration.type === "number")
    return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(value);
  if (declaration.options !== undefined)
    return declaration.options.includes(value);
  return true;
}
