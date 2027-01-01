import type { AgentBridgeHandlers } from "./agent-bridge";

/**
 * Calls one bridge handler the way the dev server's bridge does, and returns
 * its typed result; a handler the set does not declare fails the test by name.
 *
 * @example
 * await invokeBridge<PageRouteResult>(handlers, "open_page", { route: "/" });
 */
export async function invokeBridge<T>(
  handlers: AgentBridgeHandlers,
  method: string,
  params: unknown = {},
): Promise<T> {
  // Test-only fixture; method names come from test code and the handler set is its own map.
  // nosemgrep: javascript.lang.security.audit.unsafe-dynamic-method
  const handler = handlers[method];
  if (handler === undefined) throw new Error(`missing handler ${method}`);
  return (await handler(params)) as T;
}
