import type { Nodes, Parents, Root, RootContent } from "mdast";
import type { Plugin, Processor } from "unified";
import {
  assertQueryAttributes,
  splicedComponent,
} from "./component-include.js";
import {
  componentSources,
  type ComponentSource,
} from "./component-contributions.js";
import {
  failAt,
  type IncludeTag,
  type SplicedInclude,
  type SpliceContext,
} from "./include-context.js";
import { boundNames } from "./mdx-esm-bindings.js";
import { unravelJsxParagraphs } from "./mdx-jsx-flow.js";
import {
  isPageTagName,
  PARTIAL_TAG,
  pageTagFault,
  pageTagVocabulary,
} from "./page-tag-vocabulary.js";
import { splicedPartial } from "./partial-include.js";
import type { Includes, QueryFiles } from "./types.js";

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
 * A PascalCase tag that is neither built-in, `Partial`, a project component
 * nor a name the page's own ESM binds fails there too, suggesting the closest
 * tag any of those lists holds.
 *
 * The two include kinds live beside this walk — `partial-include.ts` and
 * `component-include.ts` — so each one's own rules stay readable; the walk
 * here only dispatches, records what it meets, and judges the page once.
 *
 * @example
 * await compile('<Partial file="/partials/note.md" />', {
 *   remarkPlugins: [[remarkIncludes, { partials: diskPartialFiles(root), … }, read]],
 * }); // → the nodes of partials/note.md
 */
export type ComponentSourceLoader = () => Promise<ComponentSource[]>;

export const remarkIncludes: Plugin<
  [Includes, string[], QueryFiles, ComponentSourceLoader?],
  Root
> = function (this: Processor, includes, read, queryFiles, loadComponents) {
  return async (tree, file) => {
    const components = await componentIndex(includes, loadComponents);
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
    await assertQueryAttributes(tree, queryFiles, context);
  };
};

/** The components a page may call, keyed by the tag its file contributes. */
async function componentIndex(
  includes: Includes,
  loadComponents?: ComponentSourceLoader,
): Promise<ReadonlyMap<string, ComponentSource>> {
  const sources = await (loadComponents?.() ??
    componentSources(includes.components));
  return new Map(sources.map((source) => [source.name, source]));
}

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
    const spliced = await splicedOf(node, includes, context);
    if (spliced !== undefined) {
      const included = await splicedNodes(spliced, includes, context);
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

/** What this node includes, or undefined when it includes nothing. */
function splicedOf(
  node: Nodes,
  includes: Includes,
  context: SpliceContext,
): Promise<SplicedInclude> | undefined {
  if (isPartialTag(node)) return splicedPartial(node, includes, context);
  const call = componentCallOf(node, context);
  if (call === undefined) return undefined;
  return splicedComponent(call.tag, call.component, context);
}

/**
 * The nodes an include contributes, spliced with its own file on the chain.
 * MDX's own paragraph-to-block pass never sees spliced nodes, so a lone
 * `<Note>x</Note>` in a fragment would render inside the page's `<p>`: the
 * children are unravelled once the fragment's own includes are in.
 */
async function splicedNodes(
  spliced: SplicedInclude,
  includes: Includes,
  context: SpliceContext,
): Promise<RootContent[]> {
  await spliceIncludes(spliced.tree, includes, {
    ...context,
    chain: [...context.chain, spliced.reference],
  });
  return unravelJsxParagraphs(spliced.tree.children);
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

function isPartialTag(node: Nodes): node is IncludeTag {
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
  | { readonly tag: IncludeTag; readonly component: ComponentSource }
  | undefined {
  if (node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement")
    return undefined;
  if (node.name === null) return undefined;
  const component = context.components.get(node.name);
  return component === undefined ? undefined : { tag: node, component };
}

function replaceChildren(
  parent: Parents,
  index: number,
  nodes: RootContent[],
): void {
  (parent.children as RootContent[]).splice(index, 1, ...nodes);
}
