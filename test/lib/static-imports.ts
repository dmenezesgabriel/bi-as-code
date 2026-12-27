import { parseSync } from "vite";

/**
 * Specifiers a module imports at runtime — `import type` and all-`type`
 * clauses dropped.
 *
 * @example
 * runtimeSpecifiers("a.ts", 'import { x } from "./x"; import type { T } from "t";');
 * // → ["./x"]
 */
export function runtimeSpecifiers(fileName: string, source: string): string[] {
  const { staticImports } = parseSync(fileName, source).module;
  return staticImports
    .filter(({ entries }) => !entries.length || entries.some((e) => !e.isType))
    .map(({ moduleRequest }) => moduleRequest.value);
}
