import { describe, expect, it } from "vitest";
import { filtersWithRegion } from "./filter-tool.fixture";
import {
  clearFilterFromToolParams,
  readFilterStates,
  resetFiltersFromTool,
  setFilterFromToolParams,
} from "./filter-tool-actions";

describe("filter tool actions", () => {
  it("reads every filter's serialized value and applied state", () => {
    const { filters } = filtersWithRegion();

    expect(readFilterStates(filters)).toEqual([
      { id: "region", serializedValue: "West", applied: true },
      { id: "span", serializedValue: "7", applied: true },
    ]);
  });

  it("sets one filter from tool params through the same URL-writing setter a click uses", () => {
    const { filters, port } = filtersWithRegion();

    const states = setFilterFromToolParams(filters, {
      id: "region",
      value: "East",
    });

    expect(filters.get("region")?.value).toBe("East");
    expect(port.read()?.searchParams.get("region")).toBe("East");
    expect(states).toContainEqual({
      id: "region",
      serializedValue: "East",
      applied: true,
    });
  });

  it("clears one filter from tool params and removes its URL param", () => {
    const { filters, port } = filtersWithRegion();

    const states = clearFilterFromToolParams(filters, { id: "region" });

    expect(filters.get("region")?.value).toBeUndefined();
    expect(port.read()?.searchParams.has("region")).toBe(false);
    expect(states).toContainEqual({ id: "region", applied: false });
  });

  it("resets every filter and chart selection in the collection", () => {
    const { filters, port } = filtersWithRegion();

    const states = resetFiltersFromTool(filters);

    expect(port.read()?.searchParams.toString()).toBe("");
    expect(states.every((filter) => !filter.applied)).toBe(true);
  });

  it("names an unknown filter and the available ids", () => {
    const { filters } = filtersWithRegion();

    expect(() =>
      setFilterFromToolParams(filters, { id: "missing", value: "x" }),
    ).toThrow(
      'Unknown filter id "missing" for set_filter; available ids: region, span',
    );
  });

  it("rejects malformed params with the shared tool schema message", () => {
    const { filters } = filtersWithRegion();

    expect(() => setFilterFromToolParams(filters, { id: "region" })).toThrow(
      "Invalid set_filter value undefined; expected a string",
    );
  });
});
