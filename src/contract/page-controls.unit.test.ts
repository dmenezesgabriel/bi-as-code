import { describe, expect, it } from "vitest";
import {
  CLEAR_FILTER_TOOL,
  CONSOLE_TOOLS,
  LIST_FILTERS_TOOL,
  LIST_TABLES_TOOL,
  OPEN_PAGE_TOOL,
  PAGE_CONTROL_TOOLS,
  PAGINATE_TABLE_TOOL,
  READ_CONSOLE_TOOL,
  RELOAD_PAGE_TOOL,
  RESET_FILTERS_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  SEARCH_PAGES_TOOL,
  SET_CONSOLE_SQL_TOOL,
  SET_FILTER_TOOL,
  SORT_TABLE_TOOL,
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

describe("the console tool definitions", () => {
  it("registers the three console tools in set-run-read order", () => {
    expect(CONSOLE_TOOLS.map((tool) => tool.name)).toEqual([
      "set_console_sql",
      "run_console_query",
      "read_console",
    ]);
    for (const tool of CONSOLE_TOOLS)
      expect(tool.description.length).toBeGreaterThan(0);
  });

  it("stays out of the page-control tools, which the page alone answers", () => {
    for (const tool of CONSOLE_TOOLS) {
      expect(
        PAGE_CONTROL_TOOLS.map((definition) => definition.name),
      ).not.toContain(tool.name);
    }
  });

  it("declares one required statement and two tools that take no input", () => {
    expect(SET_CONSOLE_SQL_TOOL.inputSchema).toEqual({
      type: "object",
      properties: { sql: { type: "string", description: expect.any(String) } },
      required: ["sql"],
      additionalProperties: false,
    });
    for (const tool of [RUN_CONSOLE_QUERY_TOOL, READ_CONSOLE_TOOL]) {
      expect(tool.inputSchema).toEqual({
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      });
    }
  });

  it("accepts the statement the console's editor holds, empty one included", () => {
    expect(
      parsePageControlParams(SET_CONSOLE_SQL_TOOL, { sql: "select 1" }),
    ).toEqual({ sql: "select 1" });
    expect(parsePageControlParams(SET_CONSOLE_SQL_TOOL, { sql: "" })).toEqual({
      sql: "",
    });
  });
});

describe("the table tool definitions", () => {
  it("stays out of the page-control tools biac dev advertises", () => {
    for (const tool of [
      LIST_TABLES_TOOL,
      SORT_TABLE_TOOL,
      PAGINATE_TABLE_TOOL,
    ]) {
      expect(
        PAGE_CONTROL_TOOLS.map((definition) => definition.name),
      ).not.toContain(tool.name);
      expect(tool.description.length).toBeGreaterThan(0);
    }
  });

  it("declares a closed direction enum and a 1-based integer page", () => {
    expect(SORT_TABLE_TOOL.inputSchema.properties.direction).toEqual({
      type: "string",
      description: expect.any(String),
      enum: ["asc", "desc", "none"],
    });
    expect(PAGINATE_TABLE_TOOL.inputSchema.properties.page).toEqual({
      type: "integer",
      description: expect.any(String),
      minimum: 1,
    });
  });
});

describe("the search tool definition", () => {
  it("stays out of the page-control tools biac dev advertises", () => {
    expect(PAGE_CONTROL_TOOLS.map((tool) => tool.name)).not.toContain(
      "search_pages",
    );
    expect(SEARCH_PAGES_TOOL.description.length).toBeGreaterThan(0);
    expect(SEARCH_PAGES_TOOL.description).toMatch(/page/);
  });

  it("declares one required, free-text query", () => {
    expect(SEARCH_PAGES_TOOL.inputSchema).toMatchObject({
      type: "object",
      required: ["query"],
      additionalProperties: false,
    });
    expect(SEARCH_PAGES_TOOL.inputSchema.properties.query).toEqual({
      type: "string",
      description: expect.any(String),
    });
  });

  it("accepts any query, the empty one that clears the box included", () => {
    expect(
      parsePageControlParams(SEARCH_PAGES_TOOL, { query: "fulfilment" }),
    ).toEqual({ query: "fulfilment" });
    expect(parsePageControlParams(SEARCH_PAGES_TOOL, { query: "" })).toEqual({
      query: "",
    });
  });

  it("rejects a non-string query or an extra field, naming it", () => {
    expect(() =>
      parsePageControlParams(SEARCH_PAGES_TOOL, { query: 7 }),
    ).toThrow(/search_pages query 7; expected a string/);
    expect(() =>
      parsePageControlParams(SEARCH_PAGES_TOOL, { query: "a", route: "/" }),
    ).toThrow(/search_pages.*"route"/);
  });
});

describe("parsePageControlParams typed fields", () => {
  it("accepts a declared enum value and a 1-based integer", () => {
    expect(
      parsePageControlParams(SORT_TABLE_TOOL, {
        table: "order_detail",
        column: "amount",
        direction: "none",
      }),
    ).toEqual({ table: "order_detail", column: "amount", direction: "none" });
    expect(
      parsePageControlParams(PAGINATE_TABLE_TOOL, {
        table: "order_detail",
        page: 2,
      }),
    ).toEqual({ table: "order_detail", page: 2 });
  });

  it("rejects a value outside the declared enum, naming the choices", () => {
    expect(() =>
      parsePageControlParams(SORT_TABLE_TOOL, {
        table: "order_detail",
        column: "amount",
        direction: "up",
      }),
    ).toThrow(
      /sort_table direction "up"; expected one of "asc", "desc", "none"/,
    );
  });

  it("rejects a non-integer or below-minimum page", () => {
    expect(() =>
      parsePageControlParams(PAGINATE_TABLE_TOOL, {
        table: "order_detail",
        page: 1.5,
      }),
    ).toThrow(/paginate_table page 1.5; expected an integer/);
    expect(() =>
      parsePageControlParams(PAGINATE_TABLE_TOOL, {
        table: "order_detail",
        page: 0,
      }),
    ).toThrow(/paginate_table page 0; expected an integer >= 1/);
  });
});
