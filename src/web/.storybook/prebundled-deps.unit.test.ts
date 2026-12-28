// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseSync } from "vite";
import { STORYBOOK_PREBUNDLED_DEPS } from "./prebundled-deps";
import viteConfig from "../vite.config";

const STORYBOOK_DIR = import.meta.dirname;
const SOURCE_ROOT = path.join(STORYBOOK_DIR, "../src");

/**
 * Packages only web-unit test helpers import — `vitest` from a jsdom stub,
 * `fast-check` from a fixture — so no browser ever requests them and
 * pre-bundling them would only slow every cold start.
 */
const TEST_HELPER_PACKAGES = new Set(["fast-check", "vitest"]);

interface RequestRange {
  start: number;
  end: number;
}

/** The module a request text spells, its quotes stripped. */
function requestValue(source: string, request: RequestRange): string {
  return source.slice(request.start, request.end).replace(/^["']|["']$/g, "");
}

/**
 * Specifiers read off one module: value imports, re-exports and dynamic
 * imports. Type-only imports never reach the browser, so they are not.
 */
function moduleSpecifiers(file: string, source: string): string[] {
  const { module } = parseSync(file, source);
  const imported = module.staticImports
    .filter(({ entries }) => !entries.length || entries.some((e) => !e.isType))
    .map(({ moduleRequest }) => moduleRequest.value);
  const reExported = module.staticExports.flatMap(({ entries }) =>
    entries.flatMap(({ moduleRequest, isType }) =>
      !isType && moduleRequest ? [moduleRequest.value] : [],
    ),
  );
  const lazy = module.dynamicImports.flatMap(({ moduleRequest }) =>
    moduleRequest ? [requestValue(source, moduleRequest)] : [],
  );
  return [...imported, ...reExported, ...lazy];
}

/**
 * Whether an unoptimized request for `specifier` would make Vite discover a
 * new dependency mid-run. Asset imports (`.wasm?url`, `.css`) are files, not
 * packages; virtual modules, node builtins and app aliases are not either.
 */
function isPrebundled(specifier: string): boolean {
  if (specifier.includes("?")) return false;
  if (/^(\.|\/|@\/|@contract(\/|$)|virtual:|node:|https?:)/.test(specifier))
    return false;
  return !TEST_HELPER_PACKAGES.has(specifier);
}

/** Every file under `directory` whose name `matches`, at any depth. */
function filesUnder(directory: string, matches: RegExp): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(file, matches);
    return matches.test(entry.name) ? [file] : [];
  });
}

/**
 * Every package the browser can request while the sweep renders a story: the
 * SPA's source (test files excluded — the tier never loads them) and
 * Storybook's preview annotations (its runtime is `.tsx`, its node-side config
 * is `.ts`).
 */
function browserSpecifiers(): string[] {
  const files = [
    ...filesUnder(SOURCE_ROOT, /^(?!.*\.test\.).*\.tsx?$/),
    ...filesUnder(STORYBOOK_DIR, /\.tsx$/),
  ];
  const specifiers = files.flatMap((file) =>
    moduleSpecifiers(file, readFileSync(file, "utf8")),
  );
  return [...new Set(specifiers.filter(isPrebundled))].sort();
}

/** One line per specifier, so a failure message reads as the fix. */
function report(specifiers: readonly string[]): string {
  return specifiers.length ? specifiers.join("\n") : "none";
}

describe("moduleSpecifiers", () => {
  it("keeps value imports, re-exports and lazy imports and drops type-only ones", () => {
    // Arrange
    const source = [
      'import { a, type B } from "kept";',
      'import type { C } from "type-only";',
      'export { D } from "re-exported";',
      'import "side-effect";',
      'const lazy = () => import("lazy-package");',
    ].join("\n");

    // Act
    const specifiers = moduleSpecifiers("module.tsx", source);

    // Assert
    expect(specifiers).toEqual([
      "kept",
      "side-effect",
      "re-exported",
      "lazy-package",
    ]);
  });
});

describe("isPrebundled", () => {
  it("accepts packages and rejects assets, virtual modules, builtins, aliases and test helpers", () => {
    // Arrange
    const specifiers = [
      "@codemirror/view",
      "lucide-react/icons/check",
      "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url&no-inline",
      "virtual:biac-pages",
      "node:path",
      "./sibling",
      "/absolute",
      "@/app-file",
      "@contract/page",
      "@contract",
      "vitest",
    ];

    // Act
    const targets = specifiers.filter(isPrebundled);

    // Assert
    expect(targets).toEqual(["@codemirror/view", "lucide-react/icons/check"]);
  });
});

describe("STORYBOOK_PREBUNDLED_DEPS", () => {
  it("pre-bundles every package the SPA and its stories can request", () => {
    // Arrange
    const listed = new Set(STORYBOOK_PREBUNDLED_DEPS);

    // Act
    const missing = browserSpecifiers().filter((s) => !listed.has(s));

    // Assert
    expect(
      missing,
      `add these to STORYBOOK_PREBUNDLED_DEPS, or Vite discovers them mid-sweep and answers requests in flight with 504:\n${report(missing)}`,
    ).toEqual([]);
  });

  it("lists only packages the SPA and its stories request", () => {
    // Arrange
    const requested = new Set(browserSpecifiers());

    // Act
    const stale = STORYBOOK_PREBUNDLED_DEPS.filter((s) => !requested.has(s));

    // Assert
    expect(
      stale,
      `drop these from STORYBOOK_PREBUNDLED_DEPS, or every cold start pre-bundles them for nothing:\n${report(stale)}`,
    ).toEqual([]);
  });

  it("pre-bundles every package the app's dev server forces", () => {
    // Arrange
    const listed = new Set(STORYBOOK_PREBUNDLED_DEPS);

    // Act
    const missing = (viteConfig.optimizeDeps?.include ?? []).filter(
      (specifier) => !listed.has(specifier),
    );

    // Assert
    expect(
      missing,
      `add these to STORYBOOK_PREBUNDLED_DEPS:\n${report(missing)}`,
    ).toEqual([]);
  });

  it("lists each package once", () => {
    expect(new Set(STORYBOOK_PREBUNDLED_DEPS).size).toBe(
      STORYBOOK_PREBUNDLED_DEPS.length,
    );
  });
});
