import type { Code, Root } from "mdast";
import type {
  MdxJsxAttribute,
  MdxJsxExpressionAttribute,
} from "mdast-util-mdx-jsx";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";
import { literalStrings, unboundIdentifier } from "./attribute-names.js";
import { didYouMean } from "./closest-key.js";
import { boundNames } from "./mdx-esm-bindings.js";
import type { QueryFiles, SqlBlock } from "./types.js";

const QUERIES_PREFIX = "/queries/";

/** A project with no `queries/` directory: every reference is missing. */
export const NO_QUERY_FILES: QueryFiles = {
  read: async () => undefined,
  list: async () => [],
};

/** How the page wrote a reference, which is what its failure message names. */
type ReferenceKind = "data" | "name" | "token";

/** Where a page names a query file: what to read, and where to fail if it is missing. */
interface QueryReference {
  /** The root path as written, e.g. `/queries/sales/totals`. */
  readonly name: string;
  /** How the author wrote it, quoted back in an error. */
  readonly writtenAs: string;
  readonly kind: ReferenceKind;
  readonly position: Code["position"];
}

// The web interpolator's token shape; a token is trimmed the same way.
// Fence names never start with "/", so a root-path token is always a file.
// Shared with the export build's block-closure walk (widget-exports.ts).
export const TEMPLATE_TOKEN = /\{\{([^{}]*)\}\}/g;

/**
 * Remark plugin that reads each query file a page names — a widget's
 * `data="/queries/sales/totals"` or `data={totals}` where the page binds no
 * such name, or a named sql fence's `{{/queries/sales/totals}}` — and appends
 * it to `sqlBlocks` under that reference, so the page module carries only the
 * files it uses. A `data` expression is rewritten to the string the string
 * form would have written, so the compiled module never evaluates it: a fence
 * the page declares wins over a file, as the string form resolves. An
 * expression the page's own ESM binds keeps its run-time meaning.
 *
 * A file may name other files the same way; each is read once, so a cycle
 * ships and the registry reports it when it runs. A reference whose file is
 * missing fails the page where the page wrote it, naming the closest file that
 * exists — and a `data` name that names no fence and no file fails naming the
 * closest name the page does declare.
 *
 * @example
 * await compile('<Table data="/queries/totals" />', {
 *   remarkPlugins: [[remarkQueryFiles, diskQueryFiles(root), sqlBlocks]],
 * }); // sqlBlocks → [{ name: "/queries/totals", sql: "select …" }]
 */
export const remarkQueryFiles: Plugin<[QueryFiles, SqlBlock[]], Root> =
  (queryFiles, sqlBlocks) => async (tree, file) => {
    const pending = pageReferences(tree, pageBoundNames(tree), sqlBlocks);
    const read = new Set<string>();
    for (let next = pending.shift(); next; next = pending.shift()) {
      if (read.has(next.name)) continue;
      read.add(next.name);
      const sql = await readReferenced(queryFiles, next, file, sqlBlocks);
      sqlBlocks.push({ name: next.name, sql });
      pending.push(...nestedReferences(sql, next));
    }
  };

/**
 * The query files a compiled page read, from the project root: the blocks
 * `remarkQueryFiles` appended, which alone are named by a root path.
 *
 * @example
 * queryFilesRead([{ name: "/queries/totals", sql: "…" }, { name: "orders", sql: "…" }]);
 * // → ["queries/totals.sql"]
 */
export function queryFilesRead(sqlBlocks: readonly SqlBlock[]): string[] {
  return sqlBlocks
    .filter((block) => block.name.startsWith(QUERIES_PREFIX))
    .map((block) => fileOf(block.name));
}

/** Every root-path `data` value, `data` name expression and named-fence file token, in page order. */
function pageReferences(
  tree: Root,
  bound: ReadonlySet<string>,
  blocks: readonly SqlBlock[],
): QueryReference[] {
  const references: QueryReference[] = [];
  visit(tree, (node) => {
    if (node.type === "code") {
      references.push(...fenceReferences(node));
      return;
    }
    if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
      return;
    for (const attribute of node.attributes) {
      references.push(...dataReferences(attribute, bound, blocks));
    }
  });
  return references;
}

/** The names the page's own ESM blocks bind: an identifier among them is a run-time value. */
function pageBoundNames(tree: Root): Set<string> {
  const bound = new Set<string>();
  visit(tree, "mdxjsEsm", (node) => {
    for (const name of boundNames(node)) bound.add(name);
  });
  return bound;
}

function dataReferences(
  attribute: MdxJsxAttribute | MdxJsxExpressionAttribute,
  bound: ReadonlySet<string>,
  blocks: readonly SqlBlock[],
): QueryReference[] {
  if (attribute.type !== "mdxJsxAttribute" || attribute.name !== "data")
    return [];
  const name = unboundIdentifier(attribute.value, bound);
  if (name !== undefined) return nameReferences(name, attribute, blocks);
  return literalStrings(attribute.value)
    .filter((value) => value.startsWith("/"))
    .map((name) => ({
      name,
      writtenAs: `data="${name}"`,
      kind: "data",
      position: attribute.position,
    }));
}

/**
 * A `data` value written as an identifier. The attribute is rewritten to the
 * string the widget's contract takes, so the compiled module carries a name
 * rather than an expression that would throw: the fence's own name when the
 * page declares one, else the root path of `queries/<name>.sql`, which the
 * caller reads.
 */
function nameReferences(
  name: string,
  attribute: MdxJsxAttribute,
  blocks: readonly SqlBlock[],
): QueryReference[] {
  if (blocks.some((block) => block.name === name)) {
    attribute.value = name;
    return [];
  }
  attribute.value = `${QUERIES_PREFIX}${name}`;
  return [
    {
      name: attribute.value,
      writtenAs: `data={${name}}`,
      kind: "name",
      position: attribute.position,
    },
  ];
}

/** An unnamed fence is never registered or run, so its tokens are inert. */
function fenceReferences(node: Code): QueryReference[] {
  if (node.lang !== "sql" || !node.meta?.trim()) return [];
  return fileTokens(node.value).map((name) => ({
    name,
    writtenAs: `{{${name}}}`,
    kind: "token",
    position: node.position,
  }));
}

/**
 * A file's own `{{/queries/…}}` tokens, located at the page reference that
 * pulled the file in. Evidence forbids tokens inside a file; this allows
 * them, `{{params.x}}` included, because the interpolator binds params as
 * `?` args and never splices their values into the SQL text.
 */
function nestedReferences(
  sql: string,
  parent: QueryReference,
): QueryReference[] {
  return fileTokens(sql).map((name) => ({
    name,
    writtenAs: `{{${name}}} in ${fileOf(parent.name)}`,
    kind: "token",
    position: parent.position,
  }));
}

function fileTokens(sql: string): string[] {
  return [...sql.matchAll(TEMPLATE_TOKEN)]
    .map((match) => (match[1] ?? "").trim())
    .filter((token) => token.startsWith("/"));
}

/** `/queries/sales/totals` → `sales/totals.sql`, the name under `queries/`. */
function queriesPath(name: string): string {
  return `${name.slice(QUERIES_PREFIX.length)}.sql`;
}

function fileOf(name: string): string {
  return `queries/${queriesPath(name)}`;
}

async function readReferenced(
  queryFiles: QueryFiles,
  reference: QueryReference,
  file: VFile,
  blocks: readonly SqlBlock[],
): Promise<string> {
  if (!reference.name.startsWith(QUERIES_PREFIX)) {
    file.fail(shapeMessage(reference), reference.position);
  }
  const sql = await queryFiles.read(queriesPath(reference.name));
  if (sql !== undefined) return sql;
  file.fail(
    await missingFileMessage(queryFiles, reference, blocks),
    reference.position,
  );
}

function shapeMessage(reference: QueryReference): string {
  const expected =
    reference.kind === "token"
      ? "{{/queries/<path>}}"
      : 'data="/queries/<path>"';
  // Error text only, not HTML.
  // nosemgrep: javascript.lang.security.html-in-template-string
  return `${reference.writtenAs} names no query file — expected ${expected} for queries/<path>.sql`;
}

async function missingFileMessage(
  queryFiles: QueryFiles,
  reference: QueryReference,
  blocks: readonly SqlBlock[],
): Promise<string> {
  const listed = await queryFiles.list();
  if (reference.kind === "name")
    return unknownNameMessage(reference, listed, blocks);
  const known = listed.map(
    (listed) => `${QUERIES_PREFIX}${listed.slice(0, -".sql".length)}`,
  );
  return `Query file ${fileOf(reference.name)} not found for ${reference.writtenAs}${didYouMean(reference.name, known)}`;
}

/** A name expression nothing declares: the page's fences and files are the vocabulary. */
function unknownNameMessage(
  reference: QueryReference,
  listed: readonly string[],
  blocks: readonly SqlBlock[],
): string {
  const fences = blocks
    .filter((block) => !block.name.startsWith(QUERIES_PREFIX))
    .map((block) => block.name);
  const known = [
    ...fences,
    ...listed.map((name) => name.slice(0, -".sql".length)),
  ];
  const written = reference.name.slice(QUERIES_PREFIX.length);
  return `${reference.writtenAs} names no sql fence on this page and no ${fileOf(reference.name)}${didYouMean(written, known)}`;
}
