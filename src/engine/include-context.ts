import type { Nodes, Root } from "mdast";
import type {
  MdxJsxAttribute,
  MdxJsxExpressionAttribute,
  MdxJsxFlowElement,
  MdxJsxTextElement,
} from "mdast-util-mdx-jsx";
import type { Processor } from "unified";
import type { VFile } from "vfile";
import type { QueryValue } from "./component-call-site.js";
import type { ComponentSource } from "./component-contributions.js";
import { sourceOf } from "./source-tag.js";

/** A JSX element either include kind can be: a `<Partial>` or a component tag. */
export type IncludeTag = MdxJsxFlowElement | MdxJsxTextElement;

/** What one page's splice carries down into a fragment's own includes. */
export interface SpliceContext {
  readonly page: VFile;
  readonly processor: Processor;
  /** Project-root paths read so far, in page order, each once. */
  readonly read: string[];
  /** The includes being expanded, as written, from the page inward. */
  readonly chain: readonly string[];
  /** The components this page may call, by tag name. */
  readonly components: ReadonlyMap<string, ComponentSource>;
  /** Every tag this page may write: the built-ins, `Partial` and its components. */
  readonly pageTags: readonly string[];
  /** The names the page's own ESM blocks bind — a tag the page supplies itself. */
  readonly boundTags: Set<string>;
  /** Every page-tag-shaped JSX name the walk has reached, in page order. */
  readonly writtenTags: WrittenPageTag[];
  /** How many call sites of each tag the walk has already expanded. */
  readonly ordinals: Map<string, number>;
  /** The `query` values whose block or file is known only once the page is whole. */
  readonly queries: PendingQuery[];
}

/** A tag-shaped JSX name the page wrote, held until the whole page is spliced. */
export interface WrittenPageTag {
  readonly node: Nodes;
  readonly name: string;
}

/** One `query` value a call site passed, waiting for the whole page. */
export interface PendingQuery {
  /** The tag the page wrote, as the error names it. */
  readonly tag: string;
  /** The same tag's node: where the value was written, and what to blame. */
  readonly written: IncludeTag;
  readonly query: QueryValue;
  /** The component file, named in the message. */
  readonly file: string;
}

/** What one include kind contributes: the tree to walk, and its place in the cycle chain. */
export interface SplicedInclude {
  readonly tree: Root;
  /** The file as the chain and an error name it, from the project root. */
  readonly reference: string;
}

/** Where a fault is located: a page node, or one of a tag's attributes. */
export type FaultLocation = Nodes | MdxJsxAttribute | MdxJsxExpressionAttribute;

/**
 * Fails the page at the node's own position, naming the fragment it was
 * written in. An attribute is located at itself but inherits its tag's
 * origin, since the tag is what the include stage tagged.
 */
export function failAt(
  node: FaultLocation,
  context: SpliceContext,
  message: string,
  origin?: Nodes,
): never {
  const writtenIn = sourceOf(origin ?? (node as Nodes));
  context.page.fail(
    writtenIn ? `${message} in ${writtenIn}` : message,
    node as Nodes,
  );
}

/** Fails an include that reaches back to a file the page is already inside. */
export function assertNoCycle(
  reference: string,
  tag: IncludeTag,
  context: SpliceContext,
): void {
  if (!context.chain.includes(reference)) return;
  failAt(
    tag,
    context,
    `Circular include: ${[...context.chain, reference].join(" → ")}`,
  );
}

/** Appends a file the page inlined to its watch list, once. */
export function recordRead(read: string[], path: string): void {
  if (read.includes(path)) return;
  read.push(path);
}

/**
 * The fragment names an error, preserving the line and column it came with —
 * an error inside a component or a partial has to be findable in that file.
 */
export function withFile(error: unknown, file: string): Error {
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
