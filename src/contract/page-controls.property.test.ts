import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  PAGE_CONTROL_TOOLS,
  PAGINATE_TABLE_TOOL,
  SORT_TABLE_TOOL,
  parsePageControlParams,
} from "./page-controls.js";

const tool = fc.constantFrom(...PAGE_CONTROL_TOOLS);

describe("parsePageControlParams — properties", () => {
  it("round-trips any object of string values for every tool", () => {
    fc.assert(
      fc.property(tool, fc.string(), (definition, fieldValue) => {
        const params = Object.fromEntries(
          Object.keys(definition.inputSchema.properties).map((name) => [
            name,
            fieldValue,
          ]),
        );

        const parsed = parsePageControlParams(definition, params);

        expect(parsed).toEqual(params);
      }),
    );
  });

  it("rejects any object with an extra key, naming that key", () => {
    fc.assert(
      fc.property(
        tool,
        fc.stringMatching(/^[a-z_]{1,8}$/),
        (definition, extra) => {
          fc.pre(!Object.hasOwn(definition.inputSchema.properties, extra));
          const params = { [extra]: "x" };

          expect(() => parsePageControlParams(definition, params)).toThrow(
            // Test assertion builds a regex from a fast-check string restricted to letters and underscores.
            // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
            new RegExp(JSON.stringify(extra)),
          );
        },
      ),
    );
  });

  it("rejects a non-string field value for every declared field", () => {
    fc.assert(
      fc.property(
        tool,
        fc.oneof(
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.constant([]),
        ),
        (definition, bad) => {
          const field = Object.keys(definition.inputSchema.properties)[0];
          if (field === undefined) return;
          const params = {
            ...Object.fromEntries(
              Object.keys(definition.inputSchema.properties).map((name) => [
                name,
                "ok",
              ]),
            ),
            [field]: bad,
          };

          expect(() => parsePageControlParams(definition, params)).toThrow(
            /expected a string/,
          );
        },
      ),
    );
  });
});

describe("parsePageControlParams — typed properties", () => {
  const direction = fc.constantFrom("asc", "desc", "none");

  it("round-trips any declared direction and any positive integer page", () => {
    fc.assert(
      fc.property(
        direction,
        fc.integer({ min: 1, max: 1_000_000 }),
        (value, page) => {
          expect(
            parsePageControlParams(SORT_TABLE_TOOL, {
              table: "t",
              column: "c",
              direction: value,
            }),
          ).toEqual({ table: "t", column: "c", direction: value });
          expect(
            parsePageControlParams(PAGINATE_TABLE_TOOL, { table: "t", page }),
          ).toEqual({ table: "t", page });
        },
      ),
    );
  });

  it("rejects any direction outside the declared enum, naming the choices", () => {
    fc.assert(
      fc.property(
        fc.string().filter((value) => !["asc", "desc", "none"].includes(value)),
        fc.string(),
        (value, column) => {
          expect(() =>
            parsePageControlParams(SORT_TABLE_TOOL, {
              table: "t",
              column,
              direction: value,
            }),
          ).toThrow(
            /sort_table direction .*; expected one of "asc", "desc", "none"/,
          );
        },
      ),
    );
  });

  it("rejects any integer below the declared minimum", () => {
    fc.assert(
      fc.property(fc.integer({ max: 0 }), (page) => {
        expect(() =>
          parsePageControlParams(PAGINATE_TABLE_TOOL, { table: "t", page }),
        ).toThrow(/paginate_table page .*; expected an integer >= 1/);
      }),
    );
  });

  it("rejects a non-integer page for every generated fraction", () => {
    fc.assert(
      fc.property(
        fc
          .double({ min: 1, max: 100 })
          .filter((value) => !Number.isInteger(value)),
        (page) => {
          expect(() =>
            parsePageControlParams(PAGINATE_TABLE_TOOL, { table: "t", page }),
          ).toThrow(/expected an integer/);
        },
      ),
    );
  });
});
