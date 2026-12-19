import type { PageFilterState } from "@contract/agent";
import {
  CLEAR_FILTER_TOOL,
  SET_FILTER_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import type { Filter } from "./filter";
import type { Filters } from "./filters";

/**
 * Every filter or input's state for a page-control tool result.
 *
 * @example
 * readFilterStates(filters); // [{ id: "region", serializedValue: "West", applied: true }]
 */
export function readFilterStates(filters: Filters): readonly PageFilterState[] {
  return filters.list().map((filter) => ({
    id: filter.id,
    serializedValue: filter.serializedValue,
    applied: filter.isApplied,
  }));
}

/**
 * Applies `set_filter` params through the filter's own URL-writing setter,
 * so a tool call and a click on the same control take one path.
 */
export function setFilterFromToolParams(
  filters: Filters,
  params: unknown,
): readonly PageFilterState[] {
  const { id, value } = parsePageControlParams(SET_FILTER_TOOL, params);
  requireFilter(filters, id, SET_FILTER_TOOL.name).applySerialized(value);
  return readFilterStates(filters);
}

/** Clears the filter named by `clear_filter` params and removes its URL param. */
export function clearFilterFromToolParams(
  filters: Filters,
  params: unknown,
): readonly PageFilterState[] {
  const { id } = parsePageControlParams(CLEAR_FILTER_TOOL, params);
  requireFilter(filters, id, CLEAR_FILTER_TOOL.name).applySerialized(undefined);
  return readFilterStates(filters);
}

/** Clears every filter, input and chart selection named by `reset_filters`. */
export function resetFiltersFromTool(
  filters: Filters,
): readonly PageFilterState[] {
  filters.resetAll();
  return readFilterStates(filters);
}

/** Resolves a filter id or throws naming the tool and every available id. */
function requireFilter(filters: Filters, id: string, tool: string): Filter {
  const filter = filters.get(id);
  if (filter !== undefined) return filter;
  const available = filters.list().map((item) => item.id);
  const known = available.length > 0 ? available.join(", ") : "none";
  throw new Error(
    `Unknown filter id ${JSON.stringify(id)} for ${tool}; available ids: ${known}`,
  );
}
