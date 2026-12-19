import type { PageSearchMatch, PageSearchState } from "@contract/agent";
import {
  SEARCH_PAGES_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import type { PageSearchResult } from "../search/types";
import type { WebMcpTool } from "./webmcp-context";

/**
 * What the mounted sidebar search box exposes to the browser tools. The
 * adapter owns the box's text, so a blank `text` clears the box and answers
 * no matches without loading the search documents — the Escape a reader
 * presses.
 */
export interface PageSearchPort {
  /** Types `text` into the box and answers its ranked matches. */
  search(text: string): Promise<readonly PageSearchResult[]>;
}

/**
 * The WebMCP tool for the sidebar's site-search box: type a query into the
 * box, as a reader does, and answer the pages it ranks. Each match carries
 * the route `open_page` takes, so searching and opening stay two calls on
 * one page list.
 *
 * @example
 * const tools = searchWebMcpTools(port);
 * await tools[0].execute({ query: "fulfilment" });
 * // → { query: "fulfilment", results: [{ route: "/nested/allocation", title: "Allocation" }] }
 */
export function searchWebMcpTools(port: PageSearchPort): readonly WebMcpTool[] {
  return [{ ...SEARCH_PAGES_TOOL, execute: (input) => search(port, input) }];
}

async function search(
  port: PageSearchPort,
  input: Readonly<Record<string, unknown>>,
): Promise<PageSearchState> {
  const { query } = parsePageControlParams(SEARCH_PAGES_TOOL, input);
  const matches = await port.search(query);
  return { query, results: matches.map(toMatch) };
}

function toMatch(match: PageSearchResult): PageSearchMatch {
  return { route: match.id, title: match.title };
}
