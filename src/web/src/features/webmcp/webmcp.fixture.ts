import { expect } from "vitest";
import type { AgentThemeMode, PageChromeState } from "@contract/agent";
import type { ChromeControlPort } from "./chrome-webmcp-tools";
import type {
  PageNavigationPort,
  WebMcpNavigationPage,
} from "./navigation-webmcp-tools";
import type { PageSearchPort } from "./search-webmcp-tools";
import type { PageSearchResult } from "../search/types";
import type {
  TableControlHandle,
  TableControlReadout,
} from "./table-control-registry";
import type { WebMcpContext, WebMcpTool } from "./webmcp-context";

export class FakeWebMcpContext implements WebMcpContext {
  readonly registrations: {
    tool: WebMcpTool;
    signal: AbortSignal | undefined;
  }[] = [];

  registerTool(
    tool: WebMcpTool,
    options?: { readonly signal?: AbortSignal },
  ): Promise<void> {
    this.registrations.push({ tool, signal: options?.signal });
    return Promise.resolve();
  }
}

export class FakeNavigationPort implements PageNavigationPort {
  readonly navigated: string[] = [];
  reloads = 0;
  route = "/weekly-review";

  constructor(
    readonly pages: readonly WebMcpNavigationPage[] = [
      { route: "/", title: "Home" },
      { route: "/weekly-review", title: "Weekly review" },
      { route: "/nested/page", title: "Nested page" },
    ],
  ) {}

  navigate = (route: string): void => {
    this.navigated.push(route);
    this.route = route;
  };

  reload = (): void => {
    this.reloads += 1;
  };

  currentRoute = (): string => this.route;
}

/** A shell's chrome controls in memory, for tool and hook tests. */
export class FakeChromeControl implements ChromeControlPort {
  readonly themeCalls: AgentThemeMode[] = [];
  readonly languageCalls: string[] = [];
  private readout: PageChromeState;
  /** The mode `setTheme` resolves to; defaults to the requested one. */
  private resolved: AgentThemeMode | undefined;

  constructor(readout: PageChromeState, resolved?: AgentThemeMode) {
    this.readout = readout;
    this.resolved = resolved;
  }

  read = (): PageChromeState => this.readout;

  setTheme = (mode: AgentThemeMode): AgentThemeMode => {
    this.themeCalls.push(mode);
    const resolved = this.resolved ?? mode;
    this.readout = { ...this.readout, theme: resolved };
    return resolved;
  };

  setLanguage = (language: string): void => {
    this.languageCalls.push(language);
    this.readout = { ...this.readout, language };
  };
}

/** A site-search box in memory: records each query and answers canned matches. */
export class FakeSearchPort implements PageSearchPort {
  readonly queries: string[] = [];
  private matches: readonly PageSearchResult[];
  private failure: Error | undefined;

  constructor(matches: readonly PageSearchResult[] = []) {
    this.matches = matches;
  }

  search = async (text: string): Promise<readonly PageSearchResult[]> => {
    this.queries.push(text);
    if (this.failure !== undefined) throw this.failure;
    return this.matches;
  };

  /** Rejects every later call with `error`, the way a failed load does. */
  fail(error: Error): void {
    this.failure = error;
  }
}

/** A mounted table whose sort and page are in-memory, for registry and tool tests. */
export class FakeTableControl implements TableControlHandle {
  private current: TableControlReadout;

  constructor(
    readonly name: string,
    readout: Partial<Omit<TableControlReadout, "name">> = {},
  ) {
    this.current = {
      name,
      columns: [{ id: "amount", title: "Amount" }],
      sort: null,
      page: 1,
      pageCount: 2,
      rowCount: 12,
      ...readout,
    };
  }

  read = (): TableControlReadout => this.current;

  sort = (
    column: string,
    direction: "asc" | "desc" | null,
  ): TableControlReadout => {
    this.current = {
      ...this.current,
      sort: direction === null ? null : { column, direction },
      page: 1,
    };
    return this.current;
  };

  goToPage = (page: number): TableControlReadout => {
    this.current = { ...this.current, page };
    return this.current;
  };
}

export function installWebMcpContext(context: WebMcpContext | undefined): void {
  Object.defineProperty(document, "modelContext", {
    configurable: true,
    value: context,
  });
}

export function uninstallWebMcpContext(): void {
  Reflect.deleteProperty(document, "modelContext");
}

export function toolNamed(
  tools: readonly WebMcpTool[],
  name: string,
): WebMcpTool {
  const tool = tools.find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`missing tool ${name}`);
  return tool;
}

function captureConsoleErrors(run: () => void): unknown[][] {
  const log = console.error;
  const messages: unknown[][] = [];
  console.error = (...args: unknown[]) => messages.push(args);
  try {
    run();
  } finally {
    console.error = log;
  }
  return messages;
}

export function expectAbsentWebMcpIsSilent(
  renderView: () => { container: { innerHTML: string } },
): void {
  installWebMcpContext(undefined);
  const messages = captureConsoleErrors(() => {
    const view = renderView();
    expect(view.container.innerHTML).toBe("");
  });
  expect(messages).toEqual([]);
}
