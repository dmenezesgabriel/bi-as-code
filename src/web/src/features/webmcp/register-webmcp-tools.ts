import type { WebMcpContext, WebMcpTool } from "./webmcp-context";

export type { WebMcpContext, WebMcpTool } from "./webmcp-context";

/**
 * Registers a mounted page's tools with WebMCP under one shared abort signal.
 * The returned disposer aborts that signal, which unregisters every tool.
 * With no context the call and its disposer are inert.
 *
 * @example
 * const dispose = registerWebMcpTools(getWebMcpContext(), filterTools(filters));
 * return dispose;
 */
export function registerWebMcpTools(
  context: WebMcpContext | undefined,
  tools: readonly WebMcpTool[],
): () => void {
  if (context === undefined || tools.length === 0) return () => {};
  const controller = new AbortController();
  for (const tool of tools) {
    registerOne(context, tool, controller.signal);
  }
  return () => controller.abort();
}

function registerOne(
  context: WebMcpContext,
  tool: WebMcpTool,
  signal: AbortSignal,
): void {
  void context.registerTool(tool, { signal }).catch((error: unknown) => {
    // Aborting during a pending registration is cleanup, not a failure.
    if (isAbortError(error)) return;
    console.error(
      JSON.stringify({
        event: "webmcp-register-failed",
        tool: tool.name,
        message: errorMessage(error),
      }),
    );
  });
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
