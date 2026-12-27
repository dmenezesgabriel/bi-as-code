// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runtimeSpecifiers } from "../../../../../test/lib/static-imports";

const SRC_ROOT = path.resolve(import.meta.dirname, "../..");
const ENTRY = path.join(SRC_ROOT, "main.tsx");

/** Resolves a local specifier (relative or `@/` aliased) to a source file. */
function resolveLocal(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/"))
    base = path.join(SRC_ROOT, specifier.slice(2));
  else if (specifier.startsWith("."))
    base = path.join(path.dirname(fromFile), specifier);
  else return null;
  const candidates = [
    base,
    base.replace(/\.js$/, ".ts"),
    base.replace(/\.js$/, ".tsx"),
    `${base}.ts`,
    `${base}.tsx`,
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/** Runtime bare specifiers statically reachable from `entry`. */
function staticBareSpecifiers(entry: string): Set<string> {
  const reached = new Set<string>();
  const bare = new Set<string>();
  const queue = [entry];
  for (let file = queue.shift(); file; file = queue.shift()) {
    if (reached.has(file)) continue;
    reached.add(file);
    for (const specifier of runtimeSpecifiers(
      file,
      readFileSync(file, "utf8"),
    )) {
      const local = resolveLocal(file, specifier);
      if (local !== null) queue.push(local);
      else if (!specifier.startsWith("/")) bare.add(specifier);
    }
  }
  return bare;
}

describe("SPA dev entry static imports", () => {
  it("does not statically reach the lazily loaded engines", () => {
    // Arrange
    const heavy = [
      "@duckdb/duckdb-wasm",
      "apache-arrow",
      "codemirror",
      "echarts",
      "echarts/core",
      "minisearch",
    ];

    // Act
    const reached = staticBareSpecifiers(ENTRY);

    // Assert
    expect(
      heavy.filter((specifier) => reached.has(specifier)),
      "load these through a dynamic import so a prose page never fetches them",
    ).toEqual([]);
  });
});
