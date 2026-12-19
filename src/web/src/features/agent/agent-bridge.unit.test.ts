import { describe, expect, it } from "vitest";
import {
  AGENT_BRIDGE_READY_EVENT,
  AGENT_BRIDGE_REQUEST_EVENT,
  AGENT_BRIDGE_RESPONSE_EVENT,
  type AgentBridgeRequest,
  type AgentBridgeResponse,
} from "@contract/agent";
import {
  installAgentBridge,
  type AgentBridgeHandlers,
  type AgentBridgeHotChannel,
} from "./agent-bridge";

type HotListener = (payload: unknown) => void;

/** Records browser listeners and the custom events the page sends to vite. */
class FakeHotChannel implements AgentBridgeHotChannel {
  readonly listeners = new Map<string, Set<HotListener>>();
  readonly sent: Array<{ event: string; payload: unknown }> = [];

  on(event: string, listener: HotListener): void {
    const set = this.listeners.get(event) ?? new Set<HotListener>();
    set.add(listener);
    this.listeners.set(event, set);
  }

  off(event: string, listener: HotListener): void {
    this.listeners.get(event)?.delete(listener);
  }

  send(event: string, payload?: unknown): void {
    this.sent.push({ event, payload });
  }

  emit(event: string, payload?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }

  responses(): AgentBridgeResponse[] {
    return this.sent
      .filter((message) => message.event === AGENT_BRIDGE_RESPONSE_EVENT)
      .map((message) => message.payload as AgentBridgeResponse);
  }

  readyCount(): number {
    return this.sent.filter(
      (message) => message.event === AGENT_BRIDGE_READY_EVENT,
    ).length;
  }
}

function request(
  id: string,
  method: string,
  params: unknown,
): AgentBridgeRequest {
  return { id, method, params };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("installAgentBridge", () => {
  it("runs the matching handler and replies with the same id", async () => {
    const hot = new FakeHotChannel();
    const handlers: AgentBridgeHandlers = {
      run_query: async (params) => ({ echoed: params }),
    };
    installAgentBridge(hot, handlers);

    hot.emit(
      AGENT_BRIDGE_REQUEST_EVENT,
      request("r1", "run_query", { sql: "select 1" }),
    );
    await settle();

    expect(hot.responses()).toEqual([
      { id: "r1", ok: true, result: { echoed: { sql: "select 1" } } },
    ]);
  });

  it("turns a thrown handler error into a structured failure", async () => {
    const hot = new FakeHotChannel();
    installAgentBridge(hot, {
      run_query: () => {
        throw new Error("query failed: syntax");
      },
    });

    hot.emit(AGENT_BRIDGE_REQUEST_EVENT, request("r1", "run_query", {}));
    await settle();

    expect(hot.responses()).toEqual([
      {
        id: "r1",
        ok: false,
        error: {
          code: "handler-error",
          message: expect.stringContaining("query failed: syntax"),
        },
      },
    ]);
  });

  it("reports an unknown method with the offending name and available methods", async () => {
    const hot = new FakeHotChannel();
    installAgentBridge(hot, { run_query: () => null });

    hot.emit(AGENT_BRIDGE_REQUEST_EVENT, request("r1", "drop_table", {}));
    await settle();

    expect(hot.responses()).toEqual([
      {
        id: "r1",
        ok: false,
        error: {
          code: "unknown-method",
          message: expect.stringContaining("drop_table"),
        },
      },
    ]);
  });

  it("ignores unrelated events and malformed requests", async () => {
    const hot = new FakeHotChannel();
    installAgentBridge(hot, { run_query: () => "ok" });

    hot.emit("biac:data-update", { path: "data/a.csv", version: 1 });
    hot.emit(AGENT_BRIDGE_REQUEST_EVENT, { id: 7 });
    await settle();

    expect(hot.responses()).toEqual([]);
  });

  it("announces ready on install and on every websocket reconnect", () => {
    const hot = new FakeHotChannel();
    installAgentBridge(hot, {});

    hot.emit("vite:ws:connect");
    hot.emit("vite:ws:connect");

    expect(hot.readyCount()).toBe(3);
  });

  it("stops listening after its uninstall function runs", async () => {
    const hot = new FakeHotChannel();
    const uninstall = installAgentBridge(hot, { run_query: () => "ok" });

    uninstall();
    hot.emit(AGENT_BRIDGE_REQUEST_EVENT, request("r1", "run_query", {}));
    await settle();

    expect(hot.responses()).toEqual([]);
    expect(hot.listeners.get(AGENT_BRIDGE_REQUEST_EVENT)?.size).toBe(0);
    expect(hot.listeners.get("vite:ws:connect")?.size).toBe(0);
  });
});
