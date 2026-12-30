import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  AGENT_BRIDGE_READY_EVENT,
  AGENT_BRIDGE_REQUEST_EVENT,
  AGENT_BRIDGE_RESPONSE_EVENT,
  type AgentBridgeRequest,
  type AgentBridgeResponse,
} from "../contract/agent.js";
import {
  AgentBridgeCallError,
  createAgentBridge,
  type AgentBridgeClient,
  type AgentBridgeHotChannel,
} from "./agent-bridge.js";

type HotListener = (payload: unknown, client: AgentBridgeClient) => void;

/** Records server listeners and lets tests play connected browser tabs. */
class FakeHotChannel implements AgentBridgeHotChannel {
  readonly listeners = new Map<string, Set<HotListener>>();

  on(event: string, listener: HotListener): void {
    const set = this.listeners.get(event) ?? new Set<HotListener>();
    set.add(listener);
    this.listeners.set(event, set);
  }

  off(event: string, listener: HotListener): void {
    this.listeners.get(event)?.delete(listener);
  }

  emit(event: string, payload: unknown, client: AgentBridgeClient): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(payload, client);
    }
  }
}

/** One browser tab's side of the HMR connection. */
class FakeClient implements AgentBridgeClient {
  readonly sent: Array<{ event: string; payload: unknown }> = [];

  send(event: string, payload?: unknown): void {
    this.sent.push({ event, payload });
  }

  requests(): AgentBridgeRequest[] {
    return this.sent
      .filter((message) => message.event === AGENT_BRIDGE_REQUEST_EVENT)
      .map((message) => message.payload as AgentBridgeRequest);
  }
}

interface ScheduledTimeout {
  readonly run: () => void;
  readonly ms: number;
  cancelled: boolean;
}

/** Manual timer queue, so a test decides when the 2 s deadline passes. */
function manualTimeouts() {
  const timeouts: ScheduledTimeout[] = [];
  return {
    timeouts,
    scheduleTimeout: (run: () => void, ms: number) => {
      const timeout: ScheduledTimeout = { run, ms, cancelled: false };
      timeouts.push(timeout);
      return () => {
        timeout.cancelled = true;
      };
    },
  };
}

function sequentialIds(): () => string {
  let next = 0;
  return () => `request-${++next}`;
}

function bridgeFixture() {
  const hot = new FakeHotChannel();
  const time = manualTimeouts();
  const bridge = createAgentBridge(hot, "http://localhost:5175/", {
    createId: sequentialIds(),
    scheduleTimeout: time.scheduleTimeout,
  });
  return { hot, time, bridge };
}

function registerReady(hot: FakeHotChannel, client: FakeClient): void {
  hot.emit(AGENT_BRIDGE_READY_EVENT, undefined, client);
}

function answer(
  hot: FakeHotChannel,
  client: FakeClient,
  response: AgentBridgeResponse,
): void {
  hot.emit(AGENT_BRIDGE_RESPONSE_EVENT, response, client);
}

describe("createAgentBridge", () => {
  it("sends a request to the ready tab and resolves its matching success", async () => {
    const { hot, time, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    const pending = bridge.request<number>("run_query", { sql: "select 1" });
    const request = client.requests()[0];
    expect(request).toEqual({
      id: "request-1",
      method: "run_query",
      params: { sql: "select 1" },
    });
    expect(time.timeouts[0]?.ms).toBe(10_000);

    answer(hot, client, { id: request!.id, ok: true, result: 42 });

    await expect(pending).resolves.toBe(42);
    expect(time.timeouts[0]?.cancelled).toBe(true);
  });

  it("gives every page-control method the same deadline", () => {
    // Arrange
    const { hot, time, bridge } = bridgeFixture();
    registerReady(hot, new FakeClient());

    // Act
    void bridge.request("set_filter", {});
    void bridge.request("run_query", {});
    void bridge.request("run_console_query", {});
    void bridge.request("open_page", { route: "/weekly-review" });
    void bridge.request("reload_page", {});

    // Assert — every handler's answer leaves the page only after its main
    // thread runs it: a cold DuckDB, a route commit, or a filter change that
    // re-queries a dozen charts all hold that thread, and the bridge cannot
    // tell them apart from a hung page.
    expect(time.timeouts.map((timeout) => timeout.ms)).toEqual([
      10_000, 10_000, 10_000, 10_000, 10_000,
    ]);
  });

  it("still fails a page that never answers at the work deadline", async () => {
    // Arrange — a page that never answers.
    const { hot, time, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    // Act
    const pending = bridge.request("list_filters", {});
    expect(time.timeouts[0]?.ms).toBe(10_000);
    time.timeouts[0]!.run();

    // Assert
    await expect(pending).rejects.toMatchObject({ code: "timeout" });
  });

  it("lets a navigation keep working past the interaction deadline up to the work budget", async () => {
    // Arrange — a page that never answers.
    const { hot, time, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    // Act
    const pending = bridge.request("open_page", { route: "/weekly-review" });
    expect(time.timeouts[0]?.ms).toBe(10_000);
    time.timeouts[0]!.run();

    // Assert — the work budget is the whole answer, not a later deadline.
    await expect(pending).rejects.toMatchObject({
      code: "timeout",
      message: expect.stringContaining("within 10000 ms"),
    });
    expect(time.timeouts).toHaveLength(1);
  });

  it("honours an explicit deadline over every method's own", () => {
    // Arrange
    const hot = new FakeHotChannel();
    const time = manualTimeouts();
    const bridge = createAgentBridge(hot, "http://localhost:5175/", {
      createId: sequentialIds(),
      scheduleTimeout: time.scheduleTimeout,
      timeoutMs: 50,
    });
    registerReady(hot, new FakeClient());

    // Act
    void bridge.request("run_query", {});

    // Assert
    expect(time.timeouts[0]?.ms).toBe(50);
  });

  it("keeps the work deadline for any method it does not know", () => {
    fc.assert(
      fc.property(fc.string(), (method) => {
        // Arrange
        const { hot, time, bridge } = bridgeFixture();
        registerReady(hot, new FakeClient());

        // Act
        void bridge.request(method, {});

        // Assert
        return time.timeouts[0]?.ms === 10_000;
      }),
      { numRuns: 30 },
    );
  });

  it("uses the most recently ready tab and ignores replies from another tab", async () => {
    const { hot, bridge } = bridgeFixture();
    const older = new FakeClient();
    const newer = new FakeClient();
    registerReady(hot, older);
    registerReady(hot, newer);

    const pending = bridge.request<string>("run_query", {});
    const request = newer.requests()[0];
    expect(older.requests()).toEqual([]);

    answer(hot, older, { id: request!.id, ok: true, result: "stale" });
    answer(hot, newer, { id: request!.id, ok: true, result: "fresh" });

    await expect(pending).resolves.toBe("fresh");
  });

  it("reads the dev URL lazily when it is supplied as a function", async () => {
    const hot = new FakeHotChannel();
    let devUrl = "http://localhost:5100/";
    const bridge = createAgentBridge(hot, () => devUrl);
    devUrl = "http://localhost:5175/";

    await expect(bridge.request("run_query", {})).rejects.toMatchObject({
      message: expect.stringContaining("http://localhost:5175/"),
    });
  });

  it("fails immediately with no-open-page naming the dev URL when no tab is ready", async () => {
    const { hot, time, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);
    hot.emit("vite:client:disconnect", undefined, client);

    await expect(bridge.request("run_query", {})).rejects.toMatchObject({
      code: "no-open-page",
      message: expect.stringContaining("http://localhost:5175/"),
    });
    expect(time.timeouts).toEqual([]);
  });

  it("fails pending work immediately when the selected tab disconnects", async () => {
    const { hot, time, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    const pending = bridge.request("run_query", {});
    hot.emit("vite:client:disconnect", undefined, client);

    await expect(pending).rejects.toBeInstanceOf(AgentBridgeCallError);
    await expect(pending).rejects.toMatchObject({ code: "no-open-page" });
    expect(time.timeouts[0]?.cancelled).toBe(true);
  });

  it("times out after the work deadline with a structured timeout error naming the dev URL", async () => {
    const { hot, time, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    const pending = bridge.request("set_filter", {});
    expect(time.timeouts[0]?.ms).toBe(10_000);
    time.timeouts[0]!.run();

    await expect(pending).rejects.toMatchObject({
      code: "timeout",
      message: expect.stringContaining("http://localhost:5175/"),
    });

    const request = client.requests()[0];
    answer(hot, client, { id: request!.id, ok: true, result: "late" });
  });

  it("rejects a browser-reported failure with its code and message", async () => {
    const { hot, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    const pending = bridge.request("run_query", {});
    const request = client.requests()[0];
    answer(hot, client, {
      id: request!.id,
      ok: false,
      error: { code: "handler-error", message: "query failed" },
    });

    await expect(pending).rejects.toMatchObject({
      code: "handler-error",
      message: "query failed",
    });
  });

  it("correlates two concurrent requests independently", async () => {
    const { hot, bridge } = bridgeFixture();
    const client = new FakeClient();
    registerReady(hot, client);

    const first = bridge.request<string>("run_query", { sql: "a" });
    const second = bridge.request<string>("run_query", { sql: "b" });
    const [firstRequest, secondRequest] = client.requests();

    answer(hot, client, { id: secondRequest!.id, ok: true, result: "b" });
    answer(hot, client, { id: firstRequest!.id, ok: true, result: "a" });

    await expect(first).resolves.toBe("a");
    await expect(second).resolves.toBe("b");
  });
});
