/** The WebMCP tool shape this app registers through `document.modelContext`. */
export interface WebMcpTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: object;
  execute(input: Readonly<Record<string, unknown>>): unknown | Promise<unknown>;
}

/** The browser's WebMCP context, narrowed to the one method pages need. */
export interface WebMcpContext {
  registerTool(
    tool: WebMcpTool,
    options?: { readonly signal?: AbortSignal },
  ): Promise<unknown>;
}

/**
 * Returns the live `document.modelContext` when the browser (or the official
 * polyfill loaded by a test) exposes WebMCP, and `undefined` otherwise. The
 * context itself is returned, not its method, so `registerTool` keeps its
 * receiver; absence is a normal environment and never logs.
 *
 * @example
 * registerWebMcpTools(getWebMcpContext(), tools);
 */
export function getWebMcpContext(
  target: unknown = typeof document === "undefined" ? undefined : document,
): WebMcpContext | undefined {
  if (!isRecord(target)) return undefined;
  const context = target.modelContext;
  if (!isRecord(context)) return undefined;
  if (typeof context.registerTool !== "function") return undefined;
  return context as unknown as WebMcpContext;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
