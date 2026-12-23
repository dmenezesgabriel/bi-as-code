import type { Nodes, Parents, Root, RootContent } from "mdast";
import type {
  MdxJsxAttribute,
  MdxJsxExpressionAttribute,
  MdxJsxFlowElement,
  MdxJsxTextElement,
} from "mdast-util-mdx-jsx";
import type { Plugin, Processor } from "unified";
import type { VFile } from "vfile";
import { didYouMean } from "./closest-key.js";
import {
  planCallSite,
  queryFaults,
  type CallSiteFault,
  type QueryValue,
  type WrittenAttribute,
  type WrittenValue,
} from "./component-call-site.js";
import {
  componentSources,
  type ComponentSource,
} from "./component-contributions.js";
import { expandComponent } from "./component-expansion.js";
import { boundNames } from "./mdx-esm-bindings.js";
import { pageQueryNames } from "./page-query-names.js";
import { positionedPageFile } from "./page-frontmatter.js";
import {
  isPageTagName,
  PARTIAL_TAG,
  pageTagFault,
  pageTagVocabulary,
} from "./page-tag-vocabulary.js";
import {
  partialFilePath,
  partialReference,
  type PartialReference,
} from "./partial-reference.js";
import { unravelJsxParagraphs } from "./mdx-jsx-flow.js";
import { sourceOf, tagSource } from "./source-tag.js";
import type { Includes, PartialFiles, QueryFiles } from "./types.js";

/** A JSX element named `Partial`, in flow or in prose. */
type PartialTag = MdxJsxFlowElement | MdxJsxTextElement;

/** A JSX element a page writes as a project component's tag. */
type ComponentTag = MdxJsxFlowElement | MdxJsxTextElement;

/** What one page's splice carries down into a fragment's own includes. */
interface SpliceContext {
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
interface WrittenPageTag {
  readonly node: Nodes;
  readonly name: string;
}

/** One `query` value a call site passed, waiting for the whole page. */
interface PendingQuery {
  /** The tag the page wrote, as the error names it. */
  readonly tag: string;
  /** The same tag's node: where the value was written, and what to blame. */
  readonly written: ComponentTag;
  readonly query: QueryValue;
  /** The component file, named in the message. */
  readonly file: string;
}

/**
 * Remark plugin for the compile-time include stage: it replaces
 * `<Partial file="/partials/…" />` with the nodes of the fragment it names,
 * and a project component's tag with the nodes of the component's body.
 *
 * A fragment is read from the project's `partials/` directory; a component
 * from its `components/` directory, where its file is its registration. Each
 * is parsed with the page's own processor and its tree spliced in before any
 * later stage runs, so a fragment's fences, widgets, `data="/queries/…"`
 * references, translation keys and exports register on the including page
 * exactly as if they had been written there. One may include the other; a
 * cycle fails the page naming every hop.
 *
 * A component's body is expanded for the call site that reached it first: its
 * own blocks are renamed `<Tag>@<ordinal>:<name>` so two calls keep their SQL
 * apart, and every `{{$name}}` becomes the value the call site passed. The
 * page therefore carries plain content, and the browser needs no new code.
 *
 * Every file read is appended to `read` as its project-root path, which is
 * what the page module watches (`page-transform-plugin.ts`) so an edit
 * re-transforms the pages that include it. A reference that names no file
 * fails the page at the tag's position, suggesting the closest one that exists.
 * A PascalCase tag that is neither built-in, `Partial` nor a project component
 * fails there too, suggesting the closest tag either list holds.
 *
 * @example
 * await compile('<Partial file="/partials/note.md" />', {
 *   remarkPlugins: [[remarkIncludes, { partials: diskPartialFiles(root), … }, read]],
 * }); // → the nodes of partials/note.md
 */
export const remarkIncludes: Plugin<[Includes, string[], QueryFiles], Root> =
  function (this: Processor, includes, read, queryFiles) {
    return async (tree, file) => {
      const components = await componentIndex(includes);
      const context: SpliceContext = {
        page: file,
        processor: this,
        read,
        chain: [],
        components,
        pageTags: pageTagVocabulary([...components.keys()]),
        boundTags: new Set(),
        writtenTags: [],
        ordinals: new Map(),
        queries: [],
      };
      await spliceIncludes(tree, includes, context);
      // Judged once every include is spliced: a name a fragment or a component
      // body declares is a tag the page may write, wherever on the page it is.
      assertKnownPageTags(context);
      // A component attribute of type `query` may name a fence any include
      // contributes, so it is judged once every include has been spliced.
      await assertQueryValues(tree, queryFiles, context);
    };
  };

/** The components a page may call, keyed by the tag its file contributes. */
async function componentIndex(
  includes: Includes,
): Promise<ReadonlyMap<string, ComponentSource>> {
  const sources = await componentSources(includes.components);
  return new Map(sources.map((source) => [source.name, source]));
}

/**
 * Replaces the include tags of `parent` with the nodes they name, then
 * descends into everything else — and into each spliced fragment — until no
 * tag is left. A page tag neither list holds fails the page here, at the tag.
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
    const call = componentCallOf(node, context);
    if (call !== undefined) {
      const included = await componentNodes(
        call.tag,
        call.component,
        includes,
        context,
      );
      replaceChildren(parent, index, included);
      index += included.length;
      continue;
    }
    noteBoundNames(node, context);
    notePageTag(node, context);
    if ("children" in node) await spliceIncludes(node, includes, context);
    index += 1;
  }
}

/** Adds the names one ESM block binds to the tags this page may write. */
function noteBoundNames(node: Nodes, context: SpliceContext): void {
  if (node.type !== "mdxjsEsm") return;
  for (const name of boundNames(node)) context.boundTags.add(name);
}

/**
 * Records a tag-shaped name the page wrote, to be judged once the whole page
 * — every fragment and every component body — has been spliced in.
 */
function notePageTag(node: Nodes, context: SpliceContext): void {
  if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
    return;
  if (node.name === null || !isPageTagName(node.name)) return;
  context.writtenTags.push({ node, name: node.name });
}

/**
 * Fails the first tag-shaped name no list holds: not a built-in, not
 * `Partial`, not a component's tag, and not a name the page's own ESM binds.
 * The page's own names are in the suggestion list too, so a typo of one
 * points at it.
 */
function assertKnownPageTags(context: SpliceContext): void {
  const vocabulary = [...context.pageTags, ...context.boundTags];
  for (const written of context.writtenTags) {
    const fault = pageTagFault(written.name, vocabulary);
    if (fault !== undefined) failAt(written.node, context, fault);
  }
}

function isPartialTag(node: Nodes): node is PartialTag {
  return (
    (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
    node.name === PARTIAL_TAG
  );
}

/** The component this JSX element calls, or undefined when it calls none. */
function componentCallOf(
  node: Nodes,
  context: SpliceContext,
):
  | { readonly tag: ComponentTag; readonly component: ComponentSource }
  | undefined {
  if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
    return undefined;
  if (node.name === null) return undefined;
  const component = context.components.get(node.name);
  return component === undefined ? undefined : { tag: node, component };
}

/** The nodes one `<Partial>` contributes: the fragment's tree, expanded and tagged. */
async function includedNodes(
  tag: PartialTag,
  includes: Includes,
  context: SpliceContext,
): Promise<RootContent[]> {
  const reference = referenceOf(tag, context);
  assertNoChildren(tag, context);
  assertNoCycle(written(reference), tag, context);
  const body = await readFragment(reference, tag, includes.partials, context);
  const fragment = fragmentTree(context.processor, body, reference);
  recordRead(context.read, partialFilePath(reference.name));
  // Tagged before the walk, so a fragment it includes is tagged with its own
  // file afterwards and an error names the file the line is written in.
  tagSource(fragment, partialFilePath(reference.name));
  await spliceIncludes(fragment, includes, {
    ...context,
    chain: [...context.chain, written(reference)],
  });
  // MDX's own paragraph-to-block pass never sees spliced nodes, so a lone
  // `<Note>x</Note>` in a fragment would render inside the page's `<p>`.
  return unravelJsxParagraphs(fragment.children);
}

/**
 * The nodes one component call site contributes: the component's body, its
 * own blocks named for this call site and its attributes filled in, then
 * expanded exactly like a fragment's.
 */
async function componentNodes(
  tag: ComponentTag,
  component: ComponentSource,
  includes: Includes,
  context: SpliceContext,
): Promise<RootContent[]> {
  assertNoComponentChildren(tag, component, context);
  const reference = `/${component.file}`;
  assertNoCycle(reference, tag, context);
  const body = expandedBody(tag, component, context);
  recordRead(context.read, component.file);
  tagSource(body, component.file);
  await spliceIncludes(body, includes, {
    ...context,
    chain: [...context.chain, reference],
  });
  return unravelJsxParagraphs(body.children);
}

/** The component's body as this call site reads it. */
function expandedBody(
  tag: ComponentTag,
  component: ComponentSource,
  context: SpliceContext,
): Root {
  const plan = planCallSite(
    component.name,
    component.attributes,
    writtenAttributes(tag),
  );
  const fault = plan.faults[0];
  if (fault !== undefined) failCallSite(tag, fault, component, context);
  context.queries.push(...pendingQueries(tag, component, plan.queries));
  const body = parseComponent(component, context);
  expandComponent(body, component.attributes, {
    tag: component.name,
    ordinal: nextOrdinal(component.name, context),
    values: plan.values,
    file: component.file,
    fail: (message) => failAt(tag, context, `${message} — ${component.file}`),
  });
  return body;
}

/** What the page wrote on the tag, as the three forms a compile tells apart. */
function writtenAttributes(tag: ComponentTag): WrittenAttribute[] {
  return tag.attributes.map((attribute) => {
    if (attribute.type === "mdxJsxExpressionAttribute")
      return { value: { kind: "spread" } };
    return { name: attribute.name, value: writtenValue(attribute.value) };
  });
}

/** The attribute the fault is located at, or the tag when no attribute wrote it. */
function writtenNode(tag: ComponentTag, at: number | undefined): FaultLocation {
  if (at === undefined) return tag;
  return tag.attributes[at] ?? tag;
}

function writtenValue(value: MdxJsxAttribute["value"]): WrittenValue {
  if (value === null || value === undefined) return { kind: "bare" };
  if (typeof value === "string") return { kind: "literal", text: value };
  return { kind: "computed" };
}

/** The query values this call site owes the page, located at their attribute. */
function pendingQueries(
  tag: ComponentTag,
  component: ComponentSource,
  queries: readonly QueryValue[],
): PendingQuery[] {
  return queries.map((query) => ({
    tag: component.name,
    written: tag,
    query,
    file: component.file,
  }));
}

/** Fails the page where the page wrote it, naming the component file. */
function failCallSite(
  tag: ComponentTag,
  fault: CallSiteFault,
  component: ComponentSource,
  context: SpliceContext,
): never {
  return failAt(
    writtenNode(tag, fault.at),
    context,
    `${fault.message} — ${component.file}`,
    tag,
  );
}

/** Every `query` value that names no block on the page and no query file. */
async function assertQueryValues(
  tree: Root,
  queryFiles: QueryFiles,
  context: SpliceContext,
): Promise<void> {
  if (context.queries.length === 0) return;
  const names = await pageQueryNames(tree, queryFiles);
  for (const pending of context.queries) {
    const fault = queryFaults(pending.tag, [pending.query], names)[0];
    if (fault !== undefined)
      failAt(
        writtenNode(pending.written, pending.query.at),
        context,
        `${fault.message} — ${pending.file}`,
        pending.written,
      );
  }
}

function parseComponent(
  component: ComponentSource,
  context: SpliceContext,
): Root {
  try {
    return context.processor.parse(component.body) as Root;
  } catch (error) {
    throw withFile(error, component.file);
  }
}

/** The call site's place among this tag's call sites on the page, from one. */
function nextOrdinal(tag: string, context: SpliceContext): number {
  const ordinal = (context.ordinals.get(tag) ?? 0) + 1;
  context.ordinals.set(tag, ordinal);
  return ordinal;
}

function assertNoComponentChildren(
  tag: ComponentTag,
  component: ComponentSource,
  context: SpliceContext,
): void {
  if (tag.children.length === 0) return;
  failAt(
    tag,
    context,
    `<${component.name}> takes no children — a component is a whole fragment; move the content into ${component.file} or into a partial it includes`,
  );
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
  reference: string,
  tag: PartialTag | ComponentTag,
  context: SpliceContext,
): void {
  if (!context.chain.includes(reference)) return;
  failAt(
    tag,
    context,
    `Circular include: ${[...context.chain, reference].join(" → ")}`,
  );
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

/** Where a fault is located: a page node, or one of a tag's attributes. */
type FaultLocation = Nodes | MdxJsxAttribute | MdxJsxExpressionAttribute;

/**
 * Fails the page at the node's own position, naming the fragment it was
 * written in. An attribute is located at itself but inherits its tag's
 * origin, since the tag is what the include stage tagged.
 */
function failAt(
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

function recordRead(read: string[], path: string): void {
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
