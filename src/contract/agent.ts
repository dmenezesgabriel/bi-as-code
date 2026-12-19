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
