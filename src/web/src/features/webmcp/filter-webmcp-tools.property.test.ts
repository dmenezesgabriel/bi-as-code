import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "../filters/fake-url-port";
import { Filters } from "../filters/filters";
import { filterWebMcpTools } from "./filter-webmcp-tools";

const arbitraryId = fc.string({ minLength: 1, maxLength: 20 });
const arbitraryValue = fc.string({ minLength: 1, maxLength: 30 });

describe("filterWebMcpTools — properties", () => {
  it("always exposes four unique named tools with object input schemas", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(arbitraryId, arbitraryValue)), (pairs) => {
        const filters = new Filters(new FakeFilterUrlPort("?"));
        for (const [id] of pairs) filters.ensure(id);

        const tools = filterWebMcpTools(filters);
        const names = tools.map((tool) => tool.name);

        expect(names).toEqual([
          "list_filters",
          "set_filter",
          "clear_filter",
          "reset_filters",
        ]);
        expect(new Set(names).size).toBe(names.length);
        for (const tool of tools) {
          expect(tool.description.length).toBeGreaterThan(0);
          expect(tool.inputSchema).toMatchObject({ type: "object" });
        }
      }),
    );
  });

  it("lists every mounted filter with the value it holds for an arbitrary pair", () => {
    fc.assert(
      fc.property(arbitraryId, arbitraryValue, (id, value) => {
        const filters = new Filters(new FakeFilterUrlPort("?"));
        filters.ensure(id);
        filters.ensure(id).applySerialized(value);
        const list = filterWebMcpTools(filters)[0]!;

        expect(list.execute({})).toEqual({
          filters: expect.arrayContaining([
            { id, serializedValue: value, applied: true },
          ]),
        });
      }),
    );
  });
});
