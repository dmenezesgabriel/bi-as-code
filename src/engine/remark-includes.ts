import type { Nodes, Parents, Root, RootContent } from "mdast";
import type {
  MdxJsxAttribute,
  MdxJsxFlowElement,
  MdxJsxTextElement,
} from "mdast-util-mdx-jsx";
import type { Plugin, Processor } from "unified";
import type { VFile } from "vfile";
import { didYouMean } from "./closest-key.js";
import { positionedPageFile } from "./page-frontmatter.js";
import {
  partialFilePath,
  partialReference,
  type PartialReference,
} from "./partial-reference.js";
import { unravelJsxParagraphs } from "./mdx-jsx-flow.js";
import { sourceOf, tagSource } from "./source-tag.js";
import type { Includes, PartialFiles } from "./types.js";

/** A JSX element named `Partial`, in flow or in prose. */
type PartialTag = MdxJsxFlowElement | MdxJsxTextElement;

/** What one page's splice carries down into a fragment's own includes. */
interface SpliceContext {
  readonly page: VFile;
  readonly processor: Processor;
  /** Project-root paths read so far, in page order, each once. */
  readonly read: string[];
  /** The includes being expanded, as written, from the page inward. */
  readonly chain: readonly string[];
}

/**
 * Remark plugin for `<Partial file="/partials/…" />`: it replaces the tag
 * with the nodes of the fragment it names, read from the project's
 * `partials/` directory. The fragment is parsed with the page's own
 * processor and its trees spliced in before any later stage runs, so a
 * fragment's fences, widgets, `data="/queries/…"` references, translation
 * keys and exports register on the including page exactly as if they had
 * been written there. A fragment may include another; a cycle fails the page
 * naming every hop.
 *
 * Every fragment read is appended to `read` as its project-root path, which
 * is what the page module watches (`page-transform-plugin.ts`) so an edit
 * re-transforms the pages that include it. A reference that names no file
 * fails the page at the tag's position, suggesting the closest fragment that
 * exists.
 *
 * @example
 * await compile('<Partial file="/partials/note.md" />', {
 *   remarkPlugins: [[remarkIncludes, { partials: diskPartialFiles(root), … }, read]],
 * }); // → the nodes of partials/note.md
 */
export const remarkIncludes: Plugin<[Includes, string[]], Root> = function (
  this: Processor,
  includes,
  read,
) {
  return async (tree, file) => {
    await spliceIncludes(tree, includes, {
      page: file,
      processor: this,
      read,
      chain: [],
    });
  };
};

/**
 * Replaces the include tags of `parent` with the nodes they name, then
 * descends into everything else — and into each spliced fragment — until no
 * tag is left.
 */
async function spliceIncludes(
  parent: Parents,
  includes: Includes,
  context: SpliceContext,
): Promise<void> {
  let index = 0;
  while (index < parent.children.length) {
    const node = parent.children[index]!;
    if (isPartialTag(node)) {
      const included = await includedNodes(node, includes, context);
      replaceChildren(parent, index, included);
      index += included.length;
      continue;
    }
    if ("children" in node) await spliceIncludes(node, includes, context);
    index += 1;
  }
}

function isPartialTag(node: Nodes): node is PartialTag {
  return (
    (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
    node.name === "Partial"
  );
}

/** The nodes one `<Partial>` contributes: the fragment's tree, expanded and tagged. */
async function includedNodes(
  tag: PartialTag,
  includes: Includes,
  context: SpliceContext,
): Promise<RootContent[]> {
  const reference = referenceOf(tag, context);
  assertNoChildren(tag, context);
  assertNoCycle(reference, tag, context);
  const body = await readFragment(reference, tag, includes.partials, context);
  const fragment = fragmentTree(context.processor, body, reference);
  recordRead(context.read, reference);
  await spliceIncludes(fragment, includes, {
    ...context,
    chain: [...context.chain, written(reference)],
  });
  tagSource(fragment, partialFilePath(reference.name));
  // MDX's own paragraph-to-block pass never sees spliced nodes, so a lone
  // `<Note>x</Note>` in a fragment would render inside the page's `<p>`.
  return unravelJsxParagraphs(fragment.children);
}

function referenceOf(
  tag: PartialTag,
  context: SpliceContext,
): PartialReference {
  const attribute = fileAttribute(tag);
  if (attribute === undefined)
    return failAt(
      tag,
      context,
      '<Partial> has no file — expected file="/partials/<name>.md" from the project root',
    );
  const value = attribute.value;
  if (typeof value !== "string")
    return failAt(
      tag,
      context,
      '<Partial> needs a literal file — expected file="/partials/<name>.md" (a value computed on the page is not known until the page runs)',
    );
  const read = partialReference(value);
  if (!read.ok) return failAt(tag, context, read.error);
  return read.reference;
}

function fileAttribute(tag: PartialTag): MdxJsxAttribute | undefined {
  return tag.attributes.find(
    (candidate): candidate is MdxJsxAttribute =>
      candidate.type === "mdxJsxAttribute" && candidate.name === "file",
  );
}

function assertNoChildren(tag: PartialTag, context: SpliceContext): void {
  if (tag.children.length === 0) return;
  failAt(
    tag,
    context,
    `<Partial file="${fileValue(tag)}"> takes no children — it includes the whole fragment`,
  );
}

function fileValue(tag: PartialTag): string {
  const value = fileAttribute(tag)?.value;
  return typeof value === "string" ? value : "";
}

function assertNoCycle(
  reference: PartialReference,
  tag: PartialTag,
  context: SpliceContext,
): void {
  const cycle = [...context.chain, written(reference)];
  if (!context.chain.includes(written(reference))) return;
  failAt(tag, context, `Circular partial include: ${cycle.join(" → ")}`);
}

async function readFragment(
  reference: PartialReference,
  tag: PartialTag,
  partialFiles: PartialFiles,
  context: SpliceContext,
): Promise<string> {
  const body = await partialFiles.read(reference.name);
  if (body !== undefined) return body;
  const known = (await partialFiles.list()).map((name) => written({ name }));
  return failAt(
    tag,
    context,
    `Partial file ${partialFilePath(reference.name)} not found for file="${written(reference)}"${didYouMean(written(reference), known)}`,
  );
}

/** The fragment as a tree at its own file's line numbers, front matter refused. */
function fragmentTree(
  processor: Processor,
  body: string,
  reference: PartialReference,
): Root {
  const file = partialFilePath(reference.name);
  const fragment = frontMatterStripped(body, file);
  return parseFragment(processor, String(fragment.value), file);
}

function frontMatterStripped(body: string, file: string): VFile {
  try {
    const fragment = positionedPageFile(body, file);
    assertNoFrontMatter(fragment, file);
    return fragment;
  } catch (error) {
    throw withFile(error, file);
  }
}

function assertNoFrontMatter(fragment: VFile, file: string): void {
  const declared = fragment.data.matter;
  if (declared === undefined || declared === null) return;
  if (typeof declared === "object" && Object.keys(declared).length === 0)
    return;
  const keys =
    typeof declared === "object" && !Array.isArray(declared)
      ? Object.keys(declared).join(", ")
      : "no keys";
  throw new Error(
    `${file} declares front matter (${keys}) — a partial carries body content only`,
  );
}

function parseFragment(processor: Processor, body: string, file: string): Root {
  try {
    return processor.parse(body) as Root;
  } catch (error) {
    throw withFile(error, file);
  }
}

/** The fragment names an error, preserving the line and column it came with. */
function withFile(error: unknown, file: string): Error {
  const detail = error instanceof Error ? error.message : String(error);
  const wrapped = new Error(`${detail} in ${file}`) as Error & {
    line?: number;
    column?: number;
  };
  const { line, column } = (error ?? {}) as {
    line?: unknown;
    column?: unknown;
  };
  if (typeof line === "number") wrapped.line = line;
  if (typeof column === "number") wrapped.column = column;
  return wrapped;
}

/** Fails the page at the tag's position, naming the fragment a nested tag was written in. */
function failAt(
  tag: PartialTag,
  context: SpliceContext,
  message: string,
): never {
  const origin = sourceOf(tag);
  context.page.fail(origin ? `${message} in ${origin}` : message, tag);
}

function recordRead(read: string[], reference: PartialReference): void {
  const path = partialFilePath(reference.name);
  if (read.includes(path)) return;
  read.push(path);
}

function written(reference: PartialReference): string {
  return `/${partialFilePath(reference.name)}`;
}

function replaceChildren(
  parent: Parents,
  index: number,
  nodes: RootContent[],
): void {
  (parent.children as RootContent[]).splice(index, 1, ...nodes);
}
