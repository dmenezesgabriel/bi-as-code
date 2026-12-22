/**
 * Shared definitions for the dev-only agent page controls: the MCP tools
 * registered by `biac dev` and the in-browser WebMCP tools read one set of
 * names, descriptions and input schemas, so both registrations stay in step.
 */

/** One string input field of a page-control tool, closed to `enum` when set. */
export interface PageControlStringPropertySchema {
  readonly type: "string";
  readonly description: string;
  /** The only strings the field accepts; absent means any string. */
  readonly enum?: readonly string[];
}

/** One whole-number input field of a page-control tool. */
export interface PageControlIntegerPropertySchema {
  readonly type: "integer";
  readonly description: string;
  /** The smallest accepted number; absent means no lower bound. */
  readonly minimum?: number;
}

/** One input field of a page-control tool. */
export type PageControlPropertySchema =
  PageControlStringPropertySchema | PageControlIntegerPropertySchema;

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
  | "reset_filters"
  | "list_tables"
  | "sort_table"
  | "paginate_table"
  | "read_chrome"
  | "set_theme"
  | "set_language"
  | "search_pages"
  | "set_console_sql"
  | "run_console_query"
  | "read_console";

/** One page-control tool's shared definition. */
export interface PageControlToolDefinition {
  readonly name: PageControlToolName;
  readonly description: string;
  readonly inputSchema: PageControlInputSchema;
}

/** The value a property schema admits: an enum member, a whole number or text. */
type PageControlPropertyValue<S> = S extends PageControlIntegerPropertySchema
  ? number
  : S extends { readonly enum: readonly (infer E)[] }
    ? E
    : string;

/** Validated inputs of `tool`, keyed by its declared fields. */
export type PageControlParams<T extends PageControlToolDefinition> = {
  readonly [
    K in keyof T["inputSchema"]["properties"]
  ]: PageControlPropertyValue<T["inputSchema"]["properties"][K]>;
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

export const LIST_TABLES_TOOL = {
  name: "list_tables",
  description:
    "List every table mounted on the open page with the id the table tools take, its visible columns, current sort, page and row count.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const SORT_TABLE_TOOL = {
  name: "sort_table",
  description:
    'Sort one table on the open page by a visible column, as clicking that header to the same state does; "none" restores the query order. Any sort returns to page 1.',
  inputSchema: {
    type: "object",
    properties: {
      table: {
        type: "string",
        description: "Table id from list_tables",
      },
      column: {
        type: "string",
        description: "Visible column id from list_tables",
      },
      direction: {
        type: "string",
        enum: ["asc", "desc", "none"],
        description:
          'Sort direction; "none" clears the sort and shows the query order',
      },
    },
    required: ["table", "column", "direction"],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const PAGINATE_TABLE_TOOL = {
  name: "paginate_table",
  description:
    "Show one page of a table on the open page, 1-based, as the pager buttons do.",
  inputSchema: {
    type: "object",
    properties: {
      table: {
        type: "string",
        description: "Table id from list_tables",
      },
      page: {
        type: "integer",
        minimum: 1,
        description: "1-based page number from list_tables",
      },
    },
    required: ["table", "page"],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const READ_CHROME_TOOL = {
  name: "read_chrome",
  description:
    "Read the open page's theme mode and page language, with every language the project declares.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const SET_THEME_TOOL = {
  name: "set_theme",
  description:
    "Switch the open page between light and dark mode, as the header's theme toggle does; the choice persists for this reader.",
  inputSchema: {
    type: "object",
    properties: {
      mode: {
        type: "string",
        enum: ["light", "dark"],
        description: 'Theme mode to show, "light" or "dark"',
      },
    },
    required: ["mode"],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const SET_LANGUAGE_TOOL = {
  name: "set_language",
  description:
    "Show the open page in another declared language, as the header's language menu does; the choice is stored and written to the page URL.",
  inputSchema: {
    type: "object",
    properties: {
      language: {
        type: "string",
        description: "Page language code from read_chrome's languages",
      },
    },
    required: ["language"],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const SEARCH_PAGES_TOOL = {
  name: "search_pages",
  description:
    "Search the site's pages by title, body text or keywords, as typing in the sidebar's search box does, and return the ranked matches; open one with open_page. An empty query clears the box.",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description:
          'Text to search for, for example "fulfilment"; "" clears the box',
      },
    },
    required: ["query"],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

/** Every page-control tool `biac dev` advertises over MCP. */
export const PAGE_CONTROL_TOOLS: readonly PageControlToolDefinition[] = [
  OPEN_PAGE_TOOL,
  RELOAD_PAGE_TOOL,
  LIST_FILTERS_TOOL,
  SET_FILTER_TOOL,
  CLEAR_FILTER_TOOL,
  RESET_FILTERS_TOOL,
];

export const SET_CONSOLE_SQL_TOOL = {
  name: "set_console_sql",
  description:
    'Put a statement in the open query console\'s editor, as typing or pasting it does; it does not run. The console exists only at "/__biac/console/" under biac dev.',
  inputSchema: {
    type: "object",
    properties: {
      sql: {
        type: "string",
        description: "The whole statement the console's editor should hold",
      },
    },
    required: ["sql"],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const RUN_CONSOLE_QUERY_TOOL = {
  name: "run_console_query",
  description:
    "Run the statement the open query console's editor holds, as its Run button does, and return the console's state once the result settles — its rows, one engine or refused-statement error, or the run still in flight.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

export const READ_CONSOLE_TOOL = {
  name: "read_console",
  description:
    'Read the open query console: the statement in its editor, the tables it offers, and its result with status "empty", "running", "rows" or "error"; the rows and an error never arrive together.',
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} as const satisfies PageControlToolDefinition;

/** Every tool the query console answers, on either agent surface. A dev-only
 * surface, so they answer only while its route is open. */
export const CONSOLE_TOOLS: readonly PageControlToolDefinition[] = [
  SET_CONSOLE_SQL_TOOL,
  RUN_CONSOLE_QUERY_TOOL,
  READ_CONSOLE_TOOL,
];

/**
 * Parses untrusted bridge params against a tool's shared input schema and
 * returns its typed fields. Throws naming the tool, the offending value and
 * the expected field shape.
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
  const parsed: Record<string, string | number> = {};
  for (const [name, property] of Object.entries(properties)) {
    parsed[name] = parseProperty(tool.name, name, property, params[name]);
  }
  return parsed as PageControlParams<T>;
}

/** Validates one field against its schema's type, closed domain and bound. */
function parseProperty(
  tool: string,
  name: string,
  property: PageControlPropertySchema,
  value: unknown,
): string | number {
  if (property.type === "integer") {
    if (!Number.isInteger(value)) {
      throw new Error(
        `Invalid ${tool} ${name} ${JSON.stringify(value)}; expected an integer${boundText(property)}`,
      );
    }
    const integer = value as number;
    if (property.minimum !== undefined && integer < property.minimum) {
      throw new Error(
        `Invalid ${tool} ${name} ${integer}; expected an integer >= ${property.minimum}`,
      );
    }
    return integer;
  }
  if (typeof value !== "string") {
    throw new Error(
      `Invalid ${tool} ${name} ${JSON.stringify(value)}; expected a string`,
    );
  }
  if (property.enum !== undefined && !property.enum.includes(value)) {
    throw new Error(
      `Invalid ${tool} ${name} ${JSON.stringify(value)}; expected one of ${choicesText(property.enum)}`,
    );
  }
  return value;
}

function shapeText(schema: PageControlInputSchema): string {
  const fields = Object.entries(schema.properties).map(
    ([name, property]) => `${name}: ${propertyShapeText(property)}`,
  );
  if (fields.length === 0) return "{}";
  return `{ ${fields.join(", ")} }`;
}

function propertyShapeText(property: PageControlPropertySchema): string {
  if (property.type === "integer") return `integer${boundText(property)}`;
  if (property.enum === undefined) return "string";
  return choicesText(property.enum);
}

function boundText(property: PageControlIntegerPropertySchema): string {
  return property.minimum === undefined ? "" : ` >= ${property.minimum}`;
}

function choicesText(values: readonly string[]): string {
  return values.map((value) => JSON.stringify(value)).join(", ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
