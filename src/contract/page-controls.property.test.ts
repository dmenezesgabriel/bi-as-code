import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PAGE_CONTROL_TOOLS, parsePageControlParams } from "./page-controls.js";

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
