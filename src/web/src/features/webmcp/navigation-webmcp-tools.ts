import type { PageRouteResult } from "@contract/agent";
import type { NavTree } from "@contract/manifest";
import {
  OPEN_PAGE_TOOL,
  RELOAD_PAGE_TOOL,
  parsePageControlParams,
} from "@contract/page-controls";
import { routeWithLeadingSlash } from "../pages/route-of-pathname";
import type { WebMcpTool } from "./webmcp-context";

/** One page an agent can open, labelled as its sidebar link is. */
export interface WebMcpNavigationPage {
  readonly route: string;
  readonly title: string;
}

/** What the mounted router exposes to the browser navigation tools. */
export interface PageNavigationPort {
  readonly pages: readonly WebMcpNavigationPage[];
  navigate(route: string): void | Promise<void>;
  reload(): void;
  currentRoute(): string;
}

const LIST_PAGES_TOOL = {
  name: "list_pages",
  description:
    "List the pages in the open biac tab with each route and sidebar title so the agent can choose where to navigate.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
} as const;

interface PagesResult {
  readonly pages: readonly WebMcpNavigationPage[];
}

/**
 * Flattens the sidebar tree into the page list the router can open, in the
 * order the sidebar displays it.
 *
 * @example
 * navigationPages(navTree); // [{ route: "/weekly-review", title: "Weekly review" }]
 */
export function navigationPages(
  tree: NavTree,
): readonly WebMcpNavigationPage[] {
  return [
    ...tree.rootPages,
    ...tree.directories.flatMap((dir) => dir.pages),
  ].map((page) => ({ route: page.href, title: page.name }));
}

/**
 * The WebMCP tools for the mounted router: list pages, open one with the
 * same client-side navigation a sidebar link uses, and reload the current
 * route. `open_page` and `reload_page` share the definitions the dev MCP
 * server serves.
 *
 * @example
 * const tools = navigationWebMcpTools(port);
 * await tools[1].execute({ route: "/weekly-review" });
 */
export function navigationWebMcpTools(
  port: PageNavigationPort,
): readonly WebMcpTool[] {
  return [
    {
      ...LIST_PAGES_TOOL,
      execute: (): PagesResult => ({ pages: port.pages }),
    },
    {
      ...OPEN_PAGE_TOOL,
      execute: (input) => openPage(port, input),
    },
    {
      ...RELOAD_PAGE_TOOL,
      execute: (input) => reloadPage(port, input),
    },
  ];
}

async function openPage(
  port: PageNavigationPort,
  input: Readonly<Record<string, unknown>>,
): Promise<PageRouteResult> {
  const { route } = parsePageControlParams(OPEN_PAGE_TOOL, input);
  const target = routeWithLeadingSlash(route);
  await port.navigate(target);
  return { route: target };
}

function reloadPage(
  port: PageNavigationPort,
  input: Readonly<Record<string, unknown>>,
): PageRouteResult {
  parsePageControlParams(RELOAD_PAGE_TOOL, input);
  const route = port.currentRoute();
  // Let the tool reply leave the tab before the reload tears down the page.
  setTimeout(() => port.reload(), 0);
  return { route };
}
