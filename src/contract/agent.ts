/** Default row limit for `run_query` when the caller omits `limit`. */
export const RUN_QUERY_DEFAULT_LIMIT = 100;
/** Largest row limit `run_query` accepts. */
export const RUN_QUERY_MAX_LIMIT = 1000;

/** Parameters of the `run_query` agent bridge method. */
export interface RunQueryParams {
  readonly sql: string;
  readonly limit?: number;
}

/** One row in a `run_query` result. */
export type RunQueryRow = Readonly<Record<string, unknown>>;

/** Result of the `run_query` agent bridge method. */
export interface RunQueryResult {
  readonly columns: readonly string[];
  readonly rows: readonly RunQueryRow[];
  readonly truncated: boolean;
}

/**
 * What the query console's result area shows. The four states are exclusive,
 * so rows and an error never arrive together: one run replaces the last.
 */
export type ConsoleResultState =
  | { readonly status: "empty" }
  | { readonly status: "running" }
  | {
      readonly status: "rows";
      readonly columns: readonly string[];
      readonly rows: readonly RunQueryRow[];
      readonly truncated: boolean;
    }
  | { readonly status: "error"; readonly error: string };

/**
 * The query console as it stands: the statement in its editor, the tables it
 * offers, and its result. Result of `set_console_sql`, `run_console_query` and
 * `read_console` alike, so a caller compares one shape across all three.
 */
export type ConsoleState = {
  readonly sql: string;
  readonly tables: readonly string[];
} & ConsoleResultState;

/** HMR event `biac dev` sends to a browser tab with an agent request. */
export const AGENT_BRIDGE_REQUEST_EVENT = "biac:agent-request";
/** HMR event a browser tab sends back with the outcome of one request. */
export const AGENT_BRIDGE_RESPONSE_EVENT = "biac:agent-response";
/** HMR event a browser tab sends when it installs the agent bridge. */
export const AGENT_BRIDGE_READY_EVENT = "biac:agent-ready";

/** Why an agent bridge request could not produce a result. */
export type AgentBridgeErrorCode =
  "no-open-page" | "timeout" | "unknown-method" | "handler-error";

/** One request from the dev server to a browser tab. */
export interface AgentBridgeRequest<Params = unknown> {
  readonly id: string;
  readonly method: string;
  readonly params: Params;
}

/** The structured failure returned when a browser handler did not succeed. */
export interface AgentBridgeError {
  readonly code: AgentBridgeErrorCode;
  readonly message: string;
}

/** One browser tab's answer to an {@link AgentBridgeRequest}. */
export type AgentBridgeResponse<Result = unknown> =
  | { readonly id: string; readonly ok: true; readonly result: Result }
  | {
      readonly id: string;
      readonly ok: false;
      readonly error: AgentBridgeError;
    };

/** Result of `open_page` and `reload_page`: the route the tab is on. */
export interface PageRouteResult {
  readonly route: string;
}

/** One filter or input on the open page, as `list_filters` reports it. */
export interface PageFilterState {
  readonly id: string;
  /** URL-param form of the held value; absent while the filter is cleared. */
  readonly serializedValue?: string;
  readonly applied: boolean;
}

/** Result of `list_filters` and the page-control mutations. */
export interface PageFiltersResult {
  readonly route: string;
  readonly filters: readonly PageFilterState[];
}

/** One column a table tool can sort by, as the table header labels it. */
export interface PageTableColumnState {
  readonly id: string;
  readonly title: string;
}

/** The direction a table is sorted by; absent sort means the query order. */
export interface PageTableSortState {
  readonly column: string;
  readonly direction: "asc" | "desc";
}

/** One table mounted on the open page, as `list_tables` reports it. */
export interface PageTableState {
  /** The id `sort_table` and `paginate_table` take. */
  readonly id: string;
  /** The named sql fence the table renders. */
  readonly name: string;
  /** The visible columns, in header order; only these can be sorted by. */
  readonly columns: readonly PageTableColumnState[];
  readonly sort: PageTableSortState | null;
  /** The 1-based page shown; a sort always returns to 1. */
  readonly page: number;
  readonly pageCount: number;
  readonly rowCount: number;
}

/** Result of `list_tables`. */
export interface PageTablesResult {
  readonly tables: readonly PageTableState[];
}

/** Result of `sort_table` and `paginate_table`: the table's state after it. */
export interface PageTableResult {
  readonly table: PageTableState;
}

/** One ranked page match, as `search_pages` reports it. */
export interface PageSearchMatch {
  /** The page route, as `open_page` takes it. */
  readonly route: string;
  readonly title: string;
}

/** Result of `search_pages`: the text the box holds and its ranked matches. */
export interface PageSearchState {
  readonly query: string;
  readonly results: readonly PageSearchMatch[];
}

/**
 * The open page's reader-facing settings, as `read_chrome` reports them: the
 * mode the header's theme toggle shows and the language the page renders in.
 */
export interface PageChromeState {
  readonly theme: AgentThemeMode;
  /** The language the page renders; absent when the project declares none. */
  readonly language?: string;
  /** Every language the project declares, in `translations.yaml` order. */
  readonly languages: readonly string[];
}

/** A runtime theme mode; `system` belongs to config, not a live override. */
export type AgentThemeMode = "light" | "dark";

/** The configured default theme mode, including system following. */
export type AgentConfigTheme = AgentThemeMode | "system";

/** A named system font stack accepted by the brand. */
export type AgentFontStack = "sans-serif" | "serif" | "mono";

/** One colour per mode as validated in the brand. */
export interface AgentModeColour {
  readonly light: string;
  readonly dark: string;
}

/** A validated brand palette, contrast-checked and lower-cased by the loader. */
export interface AgentBrandTheme {
  readonly colors: {
    readonly primary?: AgentModeColour;
    readonly background?: AgentModeColour;
    readonly positive?: AgentModeColour;
    readonly negative?: AgentModeColour;
    readonly field?: AgentModeColour;
    readonly sidebar?: AgentModeColour;
  };
  readonly palette: {
    readonly light?: readonly string[];
    readonly dark?: readonly string[];
  };
  readonly scale: {
    readonly light?: readonly string[];
    readonly dark?: readonly string[];
  };
  readonly fonts: {
    readonly body?: AgentFontStack;
    readonly heading?: AgentFontStack;
    readonly code?: AgentFontStack;
  };
  readonly fontSize?: number;
  readonly radius?: string;
}

/** Parameters of the browser bridge's runtime theme read. */
export interface AgentThemeRuntimeParams {
  readonly tokenNames: readonly string[];
}

/** Parameters of the browser bridge's validated theme application. */
export interface AgentApplyThemeParams extends AgentThemeRuntimeParams {
  readonly mode?: AgentThemeMode;
  readonly brand?: AgentBrandTheme;
  readonly css?: string;
}

/** What the open browser tab currently has applied. */
export interface AgentThemeRuntime {
  readonly mode: AgentThemeMode;
  readonly previewActive: boolean;
  readonly previewBrand?: AgentBrandTheme;
  readonly tokens: Readonly<Record<string, string>>;
}

/** Result of `get_theme` and `set_theme`. */
export interface AgentThemeResult {
  readonly configMode: AgentConfigTheme;
  readonly resolvedMode: AgentThemeMode;
  readonly configBrand: AgentBrandTheme;
  readonly effectiveBrand: AgentBrandTheme;
  readonly previewActive: boolean;
  readonly tokens: Readonly<Record<string, string>>;
}

/** Parameters of `write_theme_to_config`: the previewed change to persist. */
export interface AgentWriteThemeParams {
  readonly mode?: AgentThemeMode;
  readonly brand?: Readonly<Record<string, unknown>>;
}

/** Result of `write_theme_to_config` after the atomic config write. */
export interface AgentWriteThemeResult {
  readonly configMode: AgentConfigTheme;
  readonly configBrand: AgentBrandTheme;
  readonly reloaded: true;
}

/** Browser bridge method that reads the applied theme and computed tokens. */
export const AGENT_THEME_RUNTIME_METHOD = "read_theme";
/** Browser bridge method that applies server-validated theme values. */
export const AGENT_THEME_APPLY_METHOD = "apply_theme";
