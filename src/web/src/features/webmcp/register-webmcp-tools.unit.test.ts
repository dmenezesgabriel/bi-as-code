import { describe, expect, it, vi } from "vitest";
import {
  registerWebMcpTools,
  type WebMcpContext,
  type WebMcpTool,
} from "./register-webmcp-tools";

class FakeWebMcpContext implements WebMcpContext {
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

class RejectingWebMcpContext implements WebMcpContext {
  constructor(private readonly error: unknown) {}

  registerTool(): Promise<never> {
    return Promise.reject(this.error);
  }
}

async function flushPromises(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const tools: readonly WebMcpTool[] = [
  {
    name: "list_filters",
    description: "List filters",
    inputSchema: { type: "object", properties: {} },
    execute: () => ({}),
  },
];

describe("registerWebMcpTools", () => {
  it("is inert when the browser has no WebMCP context", () => {
    expect(() => registerWebMcpTools(undefined, tools)()).not.toThrow();
  });

  it("registers every tool with one abort signal", () => {
    const context = new FakeWebMcpContext();

    registerWebMcpTools(context, [tools[0]!, { ...tools[0]!, name: "x" }]);

    expect(context.registrations.map((entry) => entry.tool.name)).toEqual([
      "list_filters",
      "x",
    ]);
    expect(context.registrations[0]?.signal).toBeInstanceOf(AbortSignal);
    expect(context.registrations[1]?.signal).toBe(
      context.registrations[0]?.signal,
    );
    expect(context.registrations[0]?.signal?.aborted).toBe(false);
  });

  it("removes every tool by aborting the shared signal on dispose", () => {
    const context = new FakeWebMcpContext();
    const dispose = registerWebMcpTools(context, tools);
    const signal = context.registrations[0]?.signal;

    dispose();

    expect(signal?.aborted).toBe(true);
  });

  it("reports a real registration failure as structured JSON", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    registerWebMcpTools(new RejectingWebMcpContext(new Error("denied")), tools);
    await flushPromises();

    expect(error).toHaveBeenCalledWith(
      JSON.stringify({
        event: "webmcp-register-failed",
        tool: "list_filters",
        message: "denied",
      }),
    );
    error.mockRestore();
  });

  it("treats an AbortError from cleanup as normal and logs nothing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const abort = new DOMException("aborted", "AbortError");
    registerWebMcpTools(new RejectingWebMcpContext(abort), tools);
    await flushPromises();

    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
