/**
 * Shared definitions for the dev-only agent page controls: the MCP tools
 * registered by `biac dev` and the in-browser WebMCP tools read one set of
 * names, descriptions and input schemas, so both registrations stay in step.
 */

/** One input field of a page-control tool. */
export interface PageControlPropertySchema {
  readonly type: "string";
  readonly description: string;
}

/** The JSON Schema object shape both tool registrations accept. */
export interface PageControlInputSchema {
  readonly type: "object";
  readonly properties: Readonly<Record<string, PageControlPropertySchema>>;
  readonly required: readonly string[];
  readonly additionalProperties: false;
}

/** Names of the page-control tools. */
export type PageControlToolName =
  | "open_page"
  | "reload_page"
  | "list_filters"
  | "set_filter"
  | "clear_filter"
  | "reset_filters";

/** One page-control tool's shared definition. */
export interface PageControlToolDefinition {
  readonly name: PageControlToolName;
  readonly description: string;
  readonly inputSchema: PageControlInputSchema;
}

/** Validated string inputs of `tool`, keyed by its declared fields. */
export type PageControlParams<T extends PageControlToolDefinition> = {
  readonly [K in keyof T["inputSchema"]["properties"]]: string;
};

export const OPEN_PAGE_TOOL = {
  name: "open_page",
  description:
    "Navigate the connected biac tab to a project page route and return the route it opened.",
  inputSchema: {
    type: "object",
    properties: {
      route: {
        type: "string",
        description:
          'Page route with a leading slash, for example "/regional-orders"',
      },
    },
    required: ["route"],
    additionalProperties: false,
  },
} satisfies PageControlToolDefinition;

export const RELOAD_PAGE_TOOL = {
  name: "reload_page",
  description:
    "Reload the connected biac tab at its current route and query string.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} satisfies PageControlToolDefinition;

export const LIST_FILTERS_TOOL = {
  name: "list_filters",
  description:
    "List the open page's filters and inputs with each id, URL-param serialized value and whether it is applied.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} satisfies PageControlToolDefinition;

export const SET_FILTER_TOOL = {
  name: "set_filter",
  description:
    "Set one filter or input on the open page from a URL-param string, as if the reader changed it; the page, charts and URL update.",
  inputSchema: {
    type: "object",
    properties: {
      id: {
        type: "string",
        description: "Filter or input id from list_filters",
      },
      value: {
        type: "string",
        description:
          'Value in its URL-param string form, for example "West" or "last 7 days"',
      },
    },
    required: ["id", "value"],
    additionalProperties: false,
  },
} satisfies PageControlToolDefinition;

export const CLEAR_FILTER_TOOL = {
  name: "clear_filter",
  description:
    "Clear one filter or input on the open page, removing its URL param and restoring the unfiltered data.",
  inputSchema: {
    type: "object",
    properties: {
      id: {
        type: "string",
        description: "Filter or input id from list_filters",
      },
    },
    required: ["id"],
    additionalProperties: false,
  },
} satisfies PageControlToolDefinition;

export const RESET_FILTERS_TOOL = {
  name: "reset_filters",
  description:
    "Clear every filter, input and chart selection on the open page.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} satisfies PageControlToolDefinition;

/** Every page-control tool `biac dev` advertises over MCP. */
export const PAGE_CONTROL_TOOLS: readonly PageControlToolDefinition[] = [
  OPEN_PAGE_TOOL,
  RELOAD_PAGE_TOOL,
  LIST_FILTERS_TOOL,
  SET_FILTER_TOOL,
  CLEAR_FILTER_TOOL,
  RESET_FILTERS_TOOL,
];

/**
 * Parses untrusted bridge params against a tool's shared input schema and
 * returns its string fields. Throws naming the tool, the offending value and
 * the expected object shape.
 *
 * @example
 * parsePageControlParams(SET_FILTER_TOOL, { id: "region", value: "West" }); // → { id: "region", value: "West" }
 */
export function parsePageControlParams<T extends PageControlToolDefinition>(
  tool: T,
  params: unknown,
): PageControlParams<T> {
  const expected = shapeText(tool.inputSchema);
  if (!isRecord(params)) {
    throw new Error(
      `Invalid ${tool.name} params ${JSON.stringify(params)}; expected ${expected}`,
    );
  }
  const properties = tool.inputSchema.properties;
  const unknown = Object.keys(params).find(
    (name) => !Object.hasOwn(properties, name),
  );
  if (unknown !== undefined) {
    throw new Error(
      `Invalid ${tool.name} params ${JSON.stringify(params)}; unknown field ${JSON.stringify(unknown)}; expected ${expected}`,
    );
  }
  const parsed: Record<string, string> = {};
  for (const name of Object.keys(properties)) {
    const value = params[name];
    if (typeof value !== "string") {
      throw new Error(
        `Invalid ${tool.name} ${name} ${JSON.stringify(value)}; expected a string`,
      );
    }
    parsed[name] = value;
  }
  return parsed as PageControlParams<T>;
}

function shapeText(schema: PageControlInputSchema): string {
  const fields = Object.entries(schema.properties).map(
    ([name, property]) => `${name}: ${property.type}`,
  );
  if (fields.length === 0) return "{}";
  return `{ ${fields.join(", ")} }`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
