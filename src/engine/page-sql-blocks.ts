import { createProcessor } from "@mdx-js/mdx";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Nodes, Root } from "mdast";
import type { MdxJsxAttribute } from "mdast-util-mdx-jsx";
import { visit } from "unist-util-visit";
import { literalStrings, unboundIdentifier } from "./attribute-names.js";
import { fileStamp } from "./file-stamp.js";
import { splitFrontmatter } from "./page-frontmatter.js";
import { blockNameOf, fenceDisplays } from "./sql-fence-meta.js";
import type { SqlBlock } from "./types.js";

const QUERY_TOKEN = /\{\{\s*(\/queries\/[^\s{}]+)\s*\}\}/g;
const PARTIAL_REF = /^\/partials\/(.+)$/;
const processor = createProcessor({ format: "mdx" });

interface ScanState {
  readonly root: string;
  readonly components: ReadonlyMap<string, string>;
  readonly seen: Set<string>;
  readonly blocks: SqlBlock[];
  /** Every project file the scan read or found missing, stamped for reuse. */
  readonly deps: Map<string, string | null>;
  /** Blocks consumed only by an aggregate <Histogram>, and blocks consumed raw. */
  readonly histograms: Set<string>;
  readonly raw: Set<string>;
}

const REFERENCE_TAGS = new Set([
  "ReferenceLine",
  "ReferenceArea",
  "ReferencePoint",
]);

interface CachedScan {
  readonly blocks: SqlBlock[];
  readonly deps: Map<string, string | null>;
  readonly components: string;
}

/**
 * Per-page memo for the SQL-block scan: a page whose own file and every file
 * the scan read (page, partials, components, queries) still carry the same
 * stamps returns its blocks without re-parsing MDX. A new or removed
 * component name invalidates it too, since that changes which tags a page
 * expands.
 */
export interface PageSqlBlocksCache {
  blocks(root: string, file: string): SqlBlock[];
}

/**
 * Creates a {@link PageSqlBlocksCache}; pass it to {@link pageSqlBlocks} to
 * reuse scans across manifest checks.
 *
 * @example
 * const cache = createPageSqlBlocksCache();
 * pageSqlBlocks("/site", "pages/a.md", cache);
 */
export function createPageSqlBlocksCache(): PageSqlBlocksCache {
  const entries = new Map<string, CachedScan>();
  return {
    blocks(root, file) {
      const path = join(root, file);
      const cached = entries.get(path);
      if (cached && scanIsCurrent(root, cached)) return cached.blocks;
      const scan = scanPageSqlBlocks(root, file);
      entries.set(path, scan);
      return scan.blocks;
    },
  };
}

function scanIsCurrent(root: string, scan: CachedScan): boolean {
  if (componentSignature(root) !== scan.components) return false;
  for (const [relative, stamp] of scan.deps) {
    if (fileStamp(join(root, relative)) !== stamp) return false;
  }
  return true;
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

function componentSignature(root: string): string {
  return [...componentFiles(root).keys()].sort().join("\0");
}

function readProjectFile(
  state: ScanState,
  relative: string,
): string | undefined {
  const path = join(state.root, relative);
  let stamp: string | null;
  try {
    stamp = fileStamp(path);
  } catch {
    stamp = null;
  }
  state.deps.set(relative, stamp);
  if (stamp === null) return undefined;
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
export function pageSqlBlocks(
  root: string,
  file: string,
  cache?: PageSqlBlocksCache,
): SqlBlock[] {
  return cache
    ? cache.blocks(root, file)
    : scanPageSqlBlocks(root, file).blocks;
}

function scanPageSqlBlocks(root: string, file: string): CachedScan {
  const components = componentFiles(root);
  const state: ScanState = {
    root,
    components,
    seen: new Set(),
    blocks: [],
    deps: new Map(),
    histograms: new Set(),
    raw: new Set(),
  };
  scanMarkdown(state, file);
  for (const block of state.blocks) {
    if (state.histograms.has(block.name) && !state.raw.has(block.name)) {
      block.aggregateOnly = true;
    }
  }
  return {
    blocks: state.blocks,
    deps: state.deps,
    components: [...components.keys()].sort().join("\0"),
  };
}

function scanMarkdown(state: ScanState, relative: string): void {
  if (state.seen.has(relative)) return;
  state.seen.add(relative);
  const source = readProjectFile(state, relative);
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
      collectBlockConsumer(state, node.name, attribute);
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
  if (fenceDisplays(meta)) state.raw.add(name);
  collectQueryTokens(state, sql);
}

/** Mirrors the compiler's raw-vs-aggregate consumer scan over the MDX tree. */
function collectBlockConsumer(
  state: ScanState,
  tag: string | null,
  attribute: MdxJsxAttribute,
): void {
  if (attribute.name === "data") {
    for (const name of literalStrings(attribute.value)) {
      if (tag === "Histogram") state.histograms.add(name);
      else if (!name.startsWith("/")) state.raw.add(name);
    }
    return;
  }
  if (attribute.name !== "source" || !REFERENCE_TAGS.has(tag ?? "")) return;
  for (const name of literalStrings(attribute.value)) state.raw.add(name);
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
  collectQueryFile(state, relative, `/queries/${identifier}`);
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
  const sql = readProjectFile(state, relative);
  if (sql === undefined) return;
  state.blocks.push({ name, sql });
  collectQueryTokens(state, sql);
}
