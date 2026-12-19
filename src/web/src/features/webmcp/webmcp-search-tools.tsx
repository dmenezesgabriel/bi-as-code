import { useEffect, useMemo, useRef } from "react";
import type { PageSearchResult } from "../search/types";
import { registerWebMcpTools } from "./register-webmcp-tools";
import { searchWebMcpTools, type PageSearchPort } from "./search-webmcp-tools";
import { getWebMcpContext } from "./webmcp-context";

/**
 * Registers the sidebar search box's `search_pages` tool for as long as the
 * box is mounted, so an in-browser agent types into the same box a reader
 * does. The port is stable while the newest search reaches it through a ref,
 * so typing never re-registers. Without `document.modelContext` the hook is
 * inert and silent.
 *
 * @example
 * useWebMcpSearchTools((text) => { changeQuery(text); return find(text); });
 */
export function useWebMcpSearchTools(
  search: (text: string) => Promise<readonly PageSearchResult[]>,
): void {
  const latest = useRef(search);
  useEffect(() => {
    latest.current = search;
  });
  const port = useMemo<PageSearchPort>(
    () => ({ search: (text) => latest.current(text) }),
    [],
  );
  useEffect(
    () => registerWebMcpTools(getWebMcpContext(), searchWebMcpTools(port)),
    [port],
  );
}
