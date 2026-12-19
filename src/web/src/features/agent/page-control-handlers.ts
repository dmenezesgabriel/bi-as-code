import type {
  PageFiltersResult,
  PageFilterState,
  PageRouteResult,
} from "@contract/agent";
import {
  CLEAR_FILTER_TOOL,
  LIST_FILTERS_TOOL,
  OPEN_PAGE_TOOL,
  RELOAD_PAGE_TOOL,
  RESET_FILTERS_TOOL,
  SET_FILTER_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import type { Filter } from "../filters/filter";
import type { Filters } from "../filters/filters";
import type { AgentBridgeHandlers } from "./agent-bridge";
import {
  readPageControls,
  type MountedPageControls,
  type PageRouterControls,
} from "./page-controls";

/** Supplies what the connected browser tab currently has mounted. */
export type PageControlsProvider = () => MountedPageControls;

interface MountedPage {
  readonly router: PageRouterControls;
  readonly filters: Filters;
}

/**
 * Browser handlers for the page-control agent methods: navigation and
 * reload through the live router, and filter reads/writes through the
 * mounted `Filters` collection — the same model the page's inputs drive.
 *
 * @example
 * installAgentBridge(hot, { ...runQueryHandler(service), ...pageControlHandlers() });
 */
export function pageControlHandlers(
  readControls: PageControlsProvider = readPageControls,
): AgentBridgeHandlers {
  return {
    [OPEN_PAGE_TOOL.name]: (params) => openPage(readControls, params),
    [RELOAD_PAGE_TOOL.name]: () => reloadPage(readControls),
    [LIST_FILTERS_TOOL.name]: () => listFilters(readControls),
    [SET_FILTER_TOOL.name]: (params) => setFilter(readControls, params),
    [CLEAR_FILTER_TOOL.name]: (params) => clearFilter(readControls, params),
    [RESET_FILTERS_TOOL.name]: () => resetFilters(readControls),
  };
}

async function openPage(
  readControls: PageControlsProvider,
  params: unknown,
): Promise<PageRouteResult> {
  const { route } = parsePageControlParams(OPEN_PAGE_TOOL, params);
  const router = requireRouter(readControls());
  const target = withLeadingSlash(route);
  await router.navigate(target);
  return { route: target };
}

function reloadPage(readControls: PageControlsProvider): PageRouteResult {
  const router = requireRouter(readControls());
  const route = router.currentRoute();
  // Let the bridge reply leave the tab before the reload closes the HMR
  // socket; reloading inside the handler turns the MCP call into a timeout.
  setTimeout(() => router.reload(), 0);
  return { route };
}

function listFilters(readControls: PageControlsProvider): PageFiltersResult {
  const { router, filters } = requirePage(readControls);
  return { route: router.currentRoute(), filters: filterStates(filters) };
}

function setFilter(
  readControls: PageControlsProvider,
  params: unknown,
): PageFiltersResult {
  const { id, value } = parsePageControlParams(SET_FILTER_TOOL, params);
  const { router, filters } = requirePage(readControls);
  const filter = requireFilter(filters, id, SET_FILTER_TOOL.name);
  filter.applySerialized(value);
  return { route: router.currentRoute(), filters: filterStates(filters) };
}

function clearFilter(
  readControls: PageControlsProvider,
  params: unknown,
): PageFiltersResult {
  const { id } = parsePageControlParams(CLEAR_FILTER_TOOL, params);
  const { router, filters } = requirePage(readControls);
  const filter = requireFilter(filters, id, CLEAR_FILTER_TOOL.name);
  filter.applySerialized(undefined);
  return { route: router.currentRoute(), filters: filterStates(filters) };
}

function resetFilters(readControls: PageControlsProvider): PageFiltersResult {
  const { router, filters } = requirePage(readControls);
  filters.resetAll();
  return { route: router.currentRoute(), filters: filterStates(filters) };
}

function requirePage(readControls: PageControlsProvider): MountedPage {
  const controls = readControls();
  return {
    router: requireRouter(controls),
    filters: requireFilters(controls),
  };
}

function requireRouter(controls: MountedPageControls): PageRouterControls {
  if (controls.router !== undefined) return controls.router;
  throw new Error(
    "No page router is mounted in the connected tab; wait for the biac page to load and retry",
  );
}

function requireFilters(controls: MountedPageControls): Filters {
  if (controls.filters !== undefined) return controls.filters;
  throw new Error(
    "No page filters are mounted in the connected tab; wait for the page to finish loading and retry",
  );
}

function requireFilter(filters: Filters, id: string, tool: string): Filter {
  const filter = filters.get(id);
  if (filter !== undefined) return filter;
  const available = filters.list().map((item) => item.id);
  const known = available.length > 0 ? available.join(", ") : "none";
  throw new Error(
    `Unknown filter id ${JSON.stringify(id)} for ${tool}; available ids: ${known}`,
  );
}

function filterStates(filters: Filters): readonly PageFilterState[] {
  return filters.list().map((filter) => ({
    id: filter.id,
    serializedValue: filter.serializedValue,
    applied: filter.isApplied,
  }));
}

function withLeadingSlash(route: string): string {
  if (route.startsWith("/")) return route;
  return `/${route}`;
}
