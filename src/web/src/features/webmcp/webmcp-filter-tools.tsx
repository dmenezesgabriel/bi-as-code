import { useEffect } from "react";
import { usePageFilters } from "../filters/page-filters-context";
import { filterWebMcpTools } from "./filter-webmcp-tools";
import { registerWebMcpTools } from "./register-webmcp-tools";
import { getWebMcpContext } from "./webmcp-context";

/**
 * Registers the mounted page's filter tools for as long as its Filters
 * collection is mounted. Renders nothing and mounts nowhere without WebMCP.
 *
 * @example
 * <FiltersProvider port={browserFilterUrlPort}>
 *   <WebMcpFilterTools />
 *   <PageContent />
 * </FiltersProvider>
 */
export function WebMcpFilterTools(): null {
  const filters = usePageFilters();
  useEffect(() => {
    if (filters === undefined) return undefined;
    return registerWebMcpTools(getWebMcpContext(), filterWebMcpTools(filters));
  }, [filters]);
  return null;
}
