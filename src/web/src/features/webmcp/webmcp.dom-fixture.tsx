import { act, waitFor } from "@testing-library/react";
import { expect } from "vitest";
import type { WebMcpTool } from "./webmcp-context";
import { toolNamed, type FakeWebMcpContext } from "./webmcp.fixture";

/**
 * The tools a mounted page registered with the fake context, once it has
 * registered `count` of them.
 *
 * @example
 * const tools = await mountedTools(context, 3);
 */
export async function mountedTools(
  context: FakeWebMcpContext,
  count: number,
): Promise<readonly WebMcpTool[]> {
  await waitFor(() => expect(context.registrations).toHaveLength(count));
  return context.registrations.map((entry) => entry.tool);
}

/**
 * Unmounts the view and asserts every registration's abort signal fired, so
 * no tool outlives the component that registered it.
 *
 * @example
 * expectToolsAbortedOnUnmount(context, view.unmount);
 */
export function expectToolsAbortedOnUnmount(
  context: FakeWebMcpContext,
  unmount: () => void,
): void {
  const signals = context.registrations.map((entry) => entry.signal);
  unmount();
  expect(signals.every((signal) => signal?.aborted)).toBe(true);
}

/**
 * Runs one tool inside `act`, so the render its state change causes commits
 * before the test reads the page.
 *
 * @example
 * await callTool(tools, "set_theme", { mode: "dark" });
 */
export async function callTool(
  tools: readonly WebMcpTool[],
  name: string,
  input: Readonly<Record<string, unknown>> = {},
): Promise<unknown> {
  let result: unknown;
  await act(async () => {
    result = await toolNamed(tools, name).execute(input);
  });
  return result;
}
