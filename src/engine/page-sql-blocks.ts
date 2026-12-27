import { createProcessor } from "@mdx-js/mdx";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Nodes, Root } from "mdast";
import type { MdxJsxAttribute } from "mdast-util-mdx-jsx";
import { visit } from "unist-util-visit";
import { literalStrings, unboundIdentifier } from "./attribute-names.js";
import { splitFrontmatter } from "./page-frontmatter.js";
import { blockNameOf } from "./sql-fence-meta.js";
import type { SqlBlock } from "./types.js";

const QUERY_TOKEN = /\{\{\s*(\/queries\/[^\s{}]+)\s*\}\}/g;
const PARTIAL_REF = /^\/partials\/(.+)$/;
const processor = createProcessor({ format: "mdx" });

interface ScanState {
  readonly root: string;
  readonly components: ReadonlyMap<string, string>;
  readonly seen: Set<string>;
  readonly blocks: SqlBlock[];
}

/** Every component tag the project declares, name → project-relative file. */
function componentFiles(root: string): Map<string, string> {
  const dir = join(root, "components");
  if (!existsSync(dir)) return new Map();
  return new Map(
    readdirSync(dir)
      .filter((name) => name.endsWith(".md") || name.endsWith(".mdx"))
      .map((name) => [name.replace(/\.mdx?$/, ""), `components/${name}`]),
  );
}

function readProjectFile(root: string, relative: string): string | undefined {
  const path = join(root, relative);
  if (!existsSync(path)) return undefined;
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/**
 * The SQL text a page's blocks can execute, scanned without compiling MDX:
 * named sql fences and referenced `/queries/` files, following partials and
 * project components. Used only to pre-filter manifest tables for warming —
 * the compiled page carries the authoritative filtered table set.
 *
 * @example
 * pageSqlBlocks("/site", "pages/index.md"); // → [{ name: "orders", sql: "select …" }]
 */
export function pageSqlBlocks(root: string, file: string): SqlBlock[] {
  const state: ScanState = {
    root,
    components: componentFiles(root),
    seen: new Set(),
    blocks: [],
  };
  scanMarkdown(state, file);
  return state.blocks;
}

function scanMarkdown(state: ScanState, relative: string): void {
  if (state.seen.has(relative)) return;
  state.seen.add(relative);
  const source = readProjectFile(state.root, relative);
  if (source === undefined) return;
  let body: string;
  try {
    body = splitFrontmatter(source, relative).body;
  } catch {
    return;
  }
  let tree: Root;
  try {
    tree = processor.parse(body);
  } catch {
    scanBrokenMarkdown(state, body);
    return;
  }
  visit(tree, (node: Nodes) => collectNode(state, node));
}

const SQL_FENCE_HEADER = /^```sql[ \t]+([^\s`]+)/;

/**
 * A page mid-edit with an unclosed tag still keeps its SQL fences in the
 * manifest, so a broken save hot-updates the page instead of reloading.
 */
function scanBrokenMarkdown(state: ScanState, source: string): void {
  const lines = source.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const name = SQL_FENCE_HEADER.exec(lines[index] ?? "")?.[1];
    if (name === undefined) continue;
    const body: string[] = [];
    index += 1;
    while (index < lines.length && (lines[index] ?? "").trimEnd() !== "```") {
      body.push(lines[index] ?? "");
      index += 1;
    }
    const sql = body.join("\n");
    state.blocks.push({ name, sql });
    collectQueryTokens(state, sql);
  }
}

function collectNode(state: ScanState, node: Nodes): void {
  if (node.type === "code") {
    collectCode(state, node.lang, node.meta, node.value);
    return;
  }
  if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
    return;
  for (const attribute of node.attributes) {
    if (attribute.type === "mdxJsxAttribute") {
      collectAttribute(state, node.name, attribute);
    }
  }
  if (node.name !== null && state.components.has(node.name)) {
    scanMarkdown(state, state.components.get(node.name)!);
  }
}

function collectCode(
  state: ScanState,
  lang: string | null | undefined,
  meta: string | null | undefined,
  sql: string,
): void {
  if (lang !== "sql") return;
  const name = blockNameOf(meta);
  if (name === undefined) return;
  state.blocks.push({ name, sql });
  collectQueryTokens(state, sql);
}

function collectAttribute(
  state: ScanState,
  tag: string | null,
  attribute: MdxJsxAttribute,
): void {
  if (attribute.name === "file") {
    if (tag === "Partial") collectPartialFile(state, attribute.value);
    return;
  }
  if (attribute.name !== "data") return;
  collectDataAttribute(state, attribute.value);
}

function collectPartialFile(
  state: ScanState,
  value: MdxJsxAttribute["value"],
): void {
  const file = literalStrings(value)[0] ?? "";
  const partial = PARTIAL_REF.exec(file)?.[1];
  if (partial !== undefined) scanMarkdown(state, `partials/${partial}`);
}

function collectDataAttribute(
  state: ScanState,
  value: MdxJsxAttribute["value"],
): void {
  for (const name of literalStrings(value)) collectQueryName(state, name);
  const identifier = unboundIdentifier(value, new Set());
  if (identifier === undefined) return;
  const relative = `queries/${identifier}.sql`;
  if (existsSync(join(state.root, relative))) {
    collectQueryFile(state, relative, `/queries/${identifier}`);
  }
}

function collectQueryName(state: ScanState, name: string): void {
  if (!name.startsWith("/queries/")) return;
  collectQueryFile(
    state,
    `queries/${name.slice("/queries/".length)}.sql`,
    name,
  );
}

function collectQueryTokens(state: ScanState, sql: string): void {
  for (const match of sql.matchAll(QUERY_TOKEN)) {
    collectQueryName(state, (match[1] ?? "").trim());
  }
}

function collectQueryFile(
  state: ScanState,
  relative: string,
  name: string,
): void {
  if (state.seen.has(relative)) return;
  state.seen.add(relative);
  const sql = readProjectFile(state.root, relative);
  if (sql === undefined) return;
  state.blocks.push({ name, sql });
  collectQueryTokens(state, sql);
}
