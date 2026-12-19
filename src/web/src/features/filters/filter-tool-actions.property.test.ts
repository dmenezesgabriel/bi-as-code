import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "./fake-url-port";
import { Filters } from "./filters";
import {
  clearFilterFromToolParams,
  readFilterStates,
  setFilterFromToolParams,
} from "./filter-tool-actions";

const arbitraryId = fc.string({ minLength: 1, maxLength: 24 });
const arbitraryValue = fc.string({ minLength: 1, maxLength: 40 });

function setArbitraryValue(id: string, value: string) {
  const port = new FakeFilterUrlPort("?");
  const filters = new Filters(port);
  filters.ensure(id);
  setFilterFromToolParams(filters, { id, value });
  return { filters, port };
}

describe("filter tool actions — properties", () => {
  it("round-trips any non-empty value through set_filter and the URL", () => {
    fc.assert(
      fc.property(arbitraryId, arbitraryValue, (id, value) => {
        const { filters, port } = setArbitraryValue(id, value);

        expect(port.read()?.searchParams.get(id)).toBe(value);
        expect(readFilterStates(filters)).toContainEqual({
          id,
          serializedValue: value,
          applied: true,
        });
      }),
    );
  });

  it("removes the param and clears applied state for any set value", () => {
    fc.assert(
      fc.property(arbitraryId, arbitraryValue, (id, value) => {
        const { filters, port } = setArbitraryValue(id, value);

        clearFilterFromToolParams(filters, { id });

        expect(port.read()?.searchParams.has(id)).toBe(false);
        expect(readFilterStates(filters)).toContainEqual({
          id,
          applied: false,
        });
      }),
    );
  });
});
