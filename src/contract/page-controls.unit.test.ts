import { describe, expect, it } from "vitest";
import {
  CLEAR_FILTER_TOOL,
  LIST_FILTERS_TOOL,
  OPEN_PAGE_TOOL,
  PAGE_CONTROL_TOOLS,
  RELOAD_PAGE_TOOL,
  RESET_FILTERS_TOOL,
  SET_FILTER_TOOL,
  parsePageControlParams,
} from "./page-controls.js";

describe("PAGE_CONTROL_TOOLS", () => {
  it("defines the six page-control tools with non-empty descriptions", () => {
    expect(PAGE_CONTROL_TOOLS.map((tool) => tool.name)).toEqual([
      "open_page",
      "reload_page",
      "list_filters",
      "set_filter",
      "clear_filter",
      "reset_filters",
    ]);
    for (const tool of PAGE_CONTROL_TOOLS) {
      expect(tool.description.length).toBeGreaterThan(0);
    }
  });

  it("describes every input field as a required string property", () => {
    for (const tool of PAGE_CONTROL_TOOLS) {
      const { type, properties, required, additionalProperties } =
        tool.inputSchema;
      expect(type).toBe("object");
      expect(additionalProperties).toBe(false);
      expect(required).toEqual(Object.keys(properties));
      for (const property of Object.values(properties)) {
        expect(property.type).toBe("string");
        expect(property.description.length).toBeGreaterThan(0);
      }
    }
  });

  it("covers the route, id and value fields the tools need", () => {
    expect(OPEN_PAGE_TOOL.inputSchema.properties).toHaveProperty("route");
    expect(SET_FILTER_TOOL.inputSchema.properties).toHaveProperty("id");
    expect(SET_FILTER_TOOL.inputSchema.properties).toHaveProperty("value");
    expect(CLEAR_FILTER_TOOL.inputSchema.properties).toHaveProperty("id");
    expect(RELOAD_PAGE_TOOL.inputSchema.properties).toEqual({});
    expect(LIST_FILTERS_TOOL.inputSchema.properties).toEqual({});
    expect(RESET_FILTERS_TOOL.inputSchema.properties).toEqual({});
  });
});

describe("parsePageControlParams", () => {
  it("returns the validated string fields of a tool call", () => {
    expect(
      parsePageControlParams(SET_FILTER_TOOL, {
        id: "region",
        value: "West",
      }),
    ).toEqual({ id: "region", value: "West" });
    expect(parsePageControlParams(LIST_FILTERS_TOOL, {})).toEqual({});
  });

  it("rejects non-object params naming the tool and expected shape", () => {
    expect(() => parsePageControlParams(OPEN_PAGE_TOOL, "x")).toThrow(
      /open_page.*"x".*\{ route: string \}/,
    );
    expect(() => parsePageControlParams(OPEN_PAGE_TOOL, null)).toThrow(
      /open_page.*null.*\{ route: string \}/,
    );
  });

  it("rejects unknown fields naming the offending field", () => {
    expect(() =>
      parsePageControlParams(OPEN_PAGE_TOOL, { route: "/", extra: "x" }),
    ).toThrow(/open_page.*"extra"/);
  });

  it("rejects a non-string or missing field naming the field and value", () => {
    expect(() =>
      parsePageControlParams(SET_FILTER_TOOL, { id: 1, value: "West" }),
    ).toThrow(/set_filter id 1; expected a string/);
    expect(() =>
      parsePageControlParams(SET_FILTER_TOOL, { id: "region" }),
    ).toThrow(/set_filter value undefined; expected a string/);
  });
});
