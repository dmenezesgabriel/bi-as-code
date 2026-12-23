import type { Root } from "mdast";
import type { MdxJsxAttribute } from "mdast-util-mdx-jsx";
import {
  planCallSite,
  queryFaults,
  type CallSiteFault,
  type QueryValue,
  type WrittenAttribute,
  type WrittenValue,
} from "./component-call-site.js";
import { expandComponent } from "./component-expansion.js";
import type { ComponentSource } from "./component-contributions.js";
import {
  assertNoCycle,
  failAt,
  recordRead,
  withFile,
  type FaultLocation,
  type IncludeTag,
  type PendingQuery,
  type SplicedInclude,
  type SpliceContext,
} from "./include-context.js";
import { pageQueryNames } from "./page-query-names.js";
import { tagSource } from "./source-tag.js";
import type { QueryFiles } from "./types.js";

/**
 * The body one component call site contributes: the component's body parsed
 * with the page's own processor, its own blocks named for this call site and
 * its attributes filled in, then handed back for the page walk to descend into
 * exactly like a fragment's.
 *
 * A call site that breaks the component's declaration fails the page at the
 * attribute, naming the component file; so does a child, since a component is
 * a whole fragment.
 *
 * @example
 * const { tree, reference } = await splicedComponent(tag, component, context);
 */
export async function splicedComponent(
  tag: IncludeTag,
  component: ComponentSource,
  context: SpliceContext,
): Promise<SplicedInclude> {
  assertNoComponentChildren(tag, component, context);
  const reference = `/${component.file}`;
  assertNoCycle(reference, tag, context);
  const tree = expandedBody(tag, component, context);
  recordRead(context.read, component.file);
  tagSource(tree, component.file);
  return { tree, reference };
}

/**
 * Every `query` value that names no block on the page and no query file. Judged
 * once the whole page is spliced, because the fence a value names may come
 * from any include.
 */
export async function assertQueryAttributes(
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

/** The component's body as this call site reads it. */
function expandedBody(
  tag: IncludeTag,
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
function writtenAttributes(tag: IncludeTag): WrittenAttribute[] {
  return tag.attributes.map((attribute) => {
    if (attribute.type === "mdxJsxExpressionAttribute")
      return { value: { kind: "spread" } };
    return { name: attribute.name, value: writtenValue(attribute.value) };
  });
}

/** The attribute the fault is located at, or the tag when no attribute wrote it. */
function writtenNode(tag: IncludeTag, at: number | undefined): FaultLocation {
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
  tag: IncludeTag,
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
  tag: IncludeTag,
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
  tag: IncludeTag,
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
