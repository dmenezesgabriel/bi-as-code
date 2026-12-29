import { randomUUID } from "node:crypto";
import {
  AGENT_BRIDGE_READY_EVENT,
  AGENT_BRIDGE_REQUEST_EVENT,
  AGENT_BRIDGE_RESPONSE_EVENT,
  type AgentBridgeErrorCode,
  type AgentBridgeRequest,
  type AgentBridgeResponse,
} from "../contract/agent.js";

/** One browser tab on vite's HMR channel, as seen by the server. */
export interface AgentBridgeClient {
  send(event: string, payload?: unknown): void;
}

type HotListener = (payload: unknown, client: AgentBridgeClient) => void;

/** The slice of vite's server hot channel the bridge listens on. */
export interface AgentBridgeHotChannel {
  on(event: string, listener: HotListener): void;
  off(event: string, listener: HotListener): void;
}

/** Injectable seams for the per-method deadline and request ids. */
export interface AgentBridgeOptions {
  readonly timeoutMs?: number;
  readonly createId?: () => string;
  readonly scheduleTimeout?: (run: () => void, ms: number) => () => void;
}

/** Server side of the browser bridge: one call, one answer, one deadline. */
export interface AgentBridge {
  request<Result>(method: string, params: unknown): Promise<Result>;
}

/** The dev URL a message names, or a getter when the port is only known after listen. */
export type AgentBridgeDevUrl = string | (() => string);

/** A bridge call that failed before or instead of a successful result. */
export class AgentBridgeCallError extends Error {
  readonly code: AgentBridgeErrorCode;

  constructor(code: AgentBridgeErrorCode, message: string) {
    super(message);
    this.name = "AgentBridgeCallError";
    this.code = code;
  }
}

interface PendingRequest {
  readonly client: AgentBridgeClient;
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: AgentBridgeCallError) => void;
  readonly cancelTimeout: () => void;
}

const DEFAULT_TIMEOUT_MS = 2000;

/**
 * The deadline for a method whose answer waits on the project's own work — the
 * DuckDB engine booting its worker, or a navigation loading and committing the
 * destination page. The interaction deadline would cut that work short, which
 * is not a hang; every other method keeps it.
 */
const WORK_WAITING_METHODS: ReadonlySet<string> = new Set([
  "run_query",
  "run_console_query",
  "open_page",
  "reload_page",
]);
const WORK_TIMEOUT_MS = 10_000;

function deadlineFor(method: string, overrideMs: number | undefined): number {
  if (overrideMs !== undefined) return overrideMs;
  return WORK_WAITING_METHODS.has(method)
    ? WORK_TIMEOUT_MS
    : DEFAULT_TIMEOUT_MS;
}

function defaultScheduleTimeout(run: () => void, ms: number): () => void {
  const handle = setTimeout(run, ms);
  return () => clearTimeout(handle);
}

/**
 * Calls a method in the most recently opened browser tab over vite's HMR
 * custom events. A tab that has not installed the browser bridge is not
 * ready, so a missing page fails immediately with the dev URL to open.
 *
 * @example
 * const bridge = createAgentBridge(server.environments.client.hot, "http://localhost:5175/");
 * const rows = await bridge.request("run_query", { sql: "select 1" });
 */
export function createAgentBridge(
  hot: AgentBridgeHotChannel,
  devUrl: AgentBridgeDevUrl,
  options: AgentBridgeOptions = {},
): AgentBridge {
  const timeoutMs = options.timeoutMs;
  const createId = options.createId ?? randomUUID;
  const scheduleTimeout = options.scheduleTimeout ?? defaultScheduleTimeout;
  const readyClients = new Set<AgentBridgeClient>();
  const pending = new Map<string, PendingRequest>();
  const currentUrl = typeof devUrl === "function" ? devUrl : () => devUrl;
  const noPageMessage = () =>
    `No open biac page is connected; open ${currentUrl()} in a browser and retry`;

  const rejectPending = (
    id: string,
    code: AgentBridgeErrorCode,
    message: string,
  ) => {
    const entry = pending.get(id);
    if (entry === undefined) return;
    pending.delete(id);
    entry.cancelTimeout();
    entry.reject(new AgentBridgeCallError(code, message));
  };

  const rejectClient = (client: AgentBridgeClient) => {
    readyClients.delete(client);
    for (const [id, entry] of pending) {
      if (entry.client === client)
        rejectPending(id, "no-open-page", noPageMessage());
    }
  };

  const answer = (payload: unknown, client: AgentBridgeClient) => {
    if (!isAgentBridgeResponse(payload)) return;
    const entry = pending.get(payload.id);
    if (entry === undefined || entry.client !== client) return;
    pending.delete(payload.id);
    entry.cancelTimeout();
    if (payload.ok) {
      entry.resolve(payload.result);
      return;
    }
    entry.reject(
      new AgentBridgeCallError(payload.error.code, payload.error.message),
    );
  };

  hot.on(AGENT_BRIDGE_READY_EVENT, (_payload, client) => {
    readyClients.delete(client);
    readyClients.add(client);
  });
  hot.on("vite:client:disconnect", (_payload, client) => rejectClient(client));
  hot.on(AGENT_BRIDGE_RESPONSE_EVENT, answer);

  return {
    request: <Result>(method: string, params: unknown): Promise<Result> =>
      new Promise<Result>((resolve, reject) => {
        const client = [...readyClients].at(-1);
        if (client === undefined) {
          reject(new AgentBridgeCallError("no-open-page", noPageMessage()));
          return;
        }
        const id = createId();
        const deadlineMs = deadlineFor(method, timeoutMs);
        const cancelTimeout = scheduleTimeout(
          () =>
            rejectPending(
              id,
              "timeout",
              `The open biac page did not answer within ${deadlineMs} ms; open ${currentUrl()} and retry`,
            ),
          deadlineMs,
        );
        pending.set(id, {
          client,
          resolve: (result) => resolve(result as Result),
          reject,
          cancelTimeout,
        });
        sendRequest(client, { id, method, params }, () =>
          rejectPending(id, "no-open-page", noPageMessage()),
        );
      }),
  };
}

function sendRequest(
  client: AgentBridgeClient,
  request: AgentBridgeRequest,
  onSendFailure: () => void,
): void {
  try {
    client.send(AGENT_BRIDGE_REQUEST_EVENT, request);
  } catch {
    onSendFailure();
  }
}

function isAgentBridgeResponse(
  payload: unknown,
): payload is AgentBridgeResponse {
  if (!isRecord(payload)) return false;
  if (typeof payload.id !== "string" || typeof payload.ok !== "boolean")
    return false;
  if (payload.ok) return true;
  if (!isRecord(payload.error)) return false;
  return (
    isAgentBridgeErrorCode(payload.error.code) &&
    typeof payload.error.message === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAgentBridgeErrorCode(value: unknown): value is AgentBridgeErrorCode {
  return (
    value === "no-open-page" ||
    value === "timeout" ||
    value === "unknown-method" ||
    value === "handler-error"
  );
}
