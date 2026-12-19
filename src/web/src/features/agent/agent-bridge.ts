import {
  AGENT_BRIDGE_READY_EVENT,
  AGENT_BRIDGE_REQUEST_EVENT,
  AGENT_BRIDGE_RESPONSE_EVENT,
  type AgentBridgeError,
  type AgentBridgeRequest,
  type AgentBridgeResponse,
} from "@contract/agent";

type HotListener = (payload: unknown) => void;

/** The slice of vite's `import.meta.hot` the browser bridge uses. */
export interface AgentBridgeHotChannel {
  on(event: string, listener: HotListener): void;
  off(event: string, listener: HotListener): void;
  send(event: string, payload?: unknown): void;
}

/** Handles one method's params and returns a serializable result. */
export type AgentBridgeHandler = (
  params: unknown,
) => unknown | Promise<unknown>;

/** Methods this page answers; adding one needs no bridge change. */
export type AgentBridgeHandlers = Readonly<Record<string, AgentBridgeHandler>>;

/**
 * Installs the browser end of the agent bridge and announces readiness now
 * and after every vite websocket reconnect. Returns an uninstall function.
 *
 * @example
 * const uninstall = import.meta.hot ? installAgentBridge(import.meta.hot, handlers) : undefined;
 */
export function installAgentBridge(
  hot: AgentBridgeHotChannel,
  handlers: AgentBridgeHandlers,
): () => void {
  const announceReady = () => hot.send(AGENT_BRIDGE_READY_EVENT);
  const onRequest = (payload: unknown) => {
    void respondToRequest(hot, handlers, payload);
  };
  hot.on(AGENT_BRIDGE_REQUEST_EVENT, onRequest);
  hot.on("vite:ws:connect", announceReady);
  announceReady();
  return () => {
    hot.off(AGENT_BRIDGE_REQUEST_EVENT, onRequest);
    hot.off("vite:ws:connect", announceReady);
  };
}

async function respondToRequest(
  hot: AgentBridgeHotChannel,
  handlers: AgentBridgeHandlers,
  payload: unknown,
): Promise<void> {
  if (!isAgentBridgeRequest(payload)) return;
  const response = await runHandler(handlers, payload);
  hot.send(AGENT_BRIDGE_RESPONSE_EVENT, response);
}

async function runHandler(
  handlers: AgentBridgeHandlers,
  request: AgentBridgeRequest,
): Promise<AgentBridgeResponse> {
  const handler = Object.hasOwn(handlers, request.method)
    ? handlers[request.method]
    : undefined;
  if (handler === undefined) {
    return failure(request.id, {
      code: "unknown-method",
      message: `Unknown agent bridge method "${request.method}"; expected one of: ${methodList(handlers)}`,
    });
  }
  try {
    return { id: request.id, ok: true, result: await handler(request.params) };
  } catch (error) {
    return failure(request.id, {
      code: "handler-error",
      message: `Agent bridge method "${request.method}" failed: ${errorMessage(error)}`,
    });
  }
}

function failure(id: string, error: AgentBridgeError): AgentBridgeResponse {
  return { id, ok: false, error };
}

function methodList(handlers: AgentBridgeHandlers): string {
  const names = Object.keys(handlers);
  return names.length === 0 ? "none" : names.join(", ");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isAgentBridgeRequest(payload: unknown): payload is AgentBridgeRequest {
  if (typeof payload !== "object" || payload === null) return false;
  const record = payload as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.method === "string" &&
    "params" in record
  );
}
