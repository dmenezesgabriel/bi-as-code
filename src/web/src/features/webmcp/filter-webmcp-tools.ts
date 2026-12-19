import type { PageFilterState } from "@contract/agent";
import {
  CLEAR_FILTER_TOOL,
  LIST_FILTERS_TOOL,
  RESET_FILTERS_TOOL,
  SET_FILTER_TOOL,
  type PageControlToolDefinition,
} from "@contract/page-controls";
import {
  clearFilterFromToolParams,
  readFilterStates,
  resetFiltersFromTool,
  setFilterFromToolParams,
} from "../filters/filter-tool-actions";
import type { Filters } from "../filters/filters";
import type { WebMcpTool } from "./webmcp-context";

interface FilterToolResult {
  readonly filters: readonly PageFilterState[];
}

/**
 * The WebMCP tools for one mounted page filter collection. Every call
 * delegates to the filter tool actions the visible controls also mutate,
 * and the input schemas are the same definitions the dev MCP server serves.
 *
 * @example
 * const tools = filterWebMcpTools(filters);
 * await tools[1].execute({ id: "region", value: "West" });
 */
export function filterWebMcpTools(filters: Filters): readonly WebMcpTool[] {
  return [
    {
      ...toolFields(LIST_FILTERS_TOOL),
      execute: () => filterResult(readFilterStates(filters)),
    },
    {
      ...toolFields(SET_FILTER_TOOL),
      execute: (input) => filterResult(setFilterFromToolParams(filters, input)),
    },
    {
      ...toolFields(CLEAR_FILTER_TOOL),
      execute: (input) =>
        filterResult(clearFilterFromToolParams(filters, input)),
    },
    {
      ...toolFields(RESET_FILTERS_TOOL),
      execute: () => filterResult(resetFiltersFromTool(filters)),
    },
  ];
}

function toolFields(
  definition: PageControlToolDefinition,
): Pick<WebMcpTool, "name" | "description" | "inputSchema"> {
  return {
    name: definition.name,
    description: definition.description,
    inputSchema: definition.inputSchema,
  };
}

function filterResult(filters: readonly PageFilterState[]): FilterToolResult {
  return { filters };
}
