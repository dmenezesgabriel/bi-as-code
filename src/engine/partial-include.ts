import type { Root } from "mdast";
import type { MdxJsxAttribute } from "mdast-util-mdx-jsx";
import type { Processor } from "unified";
import type { VFile } from "vfile";
import { didYouMean } from "./closest-key.js";
import {
  assertNoCycle,
  failAt,
  recordRead,
  withFile,
  type IncludeTag,
  type SplicedInclude,
  type SpliceContext,
} from "./include-context.js";
import { positionedPageFile } from "./page-frontmatter.js";
import {
  partialFilePath,
  partialReference,
  type PartialReference,
} from "./partial-reference.js";
import { tagSource } from "./source-tag.js";
import type { Includes, PartialFiles } from "./types.js";

/**
 * The fragment one `<Partial file="/partials/…" />` contributes: read from the
 * project's `partials/`, parsed with the page's own processor, tagged with its
 * own file so an error names the line the author wrote, and handed back for
 * the page walk to descend into.
 *
 * A reference that names no file fails the page at the tag, suggesting the
 * closest one that exists. A fragment declares no front matter: it is body
 * content, spliced into a page that has one.
 *
 * @example
 * const { tree, reference } = await splicedPartial(tag, includes, context);
 */
export async function splicedPartial(
  tag: IncludeTag,
  includes: Includes,
  context: SpliceContext,
): Promise<SplicedInclude> {
  const reference = referenceOf(tag, context);
  assertNoChildren(tag, context);
  const written = writtenOf(reference);
  assertNoCycle(written, tag, context);
  const body = await readFragment(reference, tag, includes.partials, context);
  const tree = fragmentTree(context.processor, body, reference);
  recordRead(context.read, partialFilePath(reference.name));
  // Tagged before the walk, so a fragment it includes is tagged with its own
  // file afterwards and an error names the file the line is written in.
  tagSource(tree, partialFilePath(reference.name));
  return { tree, reference: written };
}

function referenceOf(
  tag: IncludeTag,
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

function fileAttribute(tag: IncludeTag): MdxJsxAttribute | undefined {
  return tag.attributes.find(
    (candidate): candidate is MdxJsxAttribute =>
      candidate.type === "mdxJsxAttribute" && candidate.name === "file",
  );
}

function assertNoChildren(tag: IncludeTag, context: SpliceContext): void {
  if (tag.children.length === 0) return;
  failAt(
    tag,
    context,
    // Error text only, not HTML.
    // nosemgrep: javascript.lang.security.html-in-template-string
    `<Partial file="${fileValue(tag)}"> takes no children — it includes the whole fragment`,
  );
}

function fileValue(tag: IncludeTag): string {
  const value = fileAttribute(tag)?.value;
  return typeof value === "string" ? value : "";
}

async function readFragment(
  reference: PartialReference,
  tag: IncludeTag,
  partialFiles: PartialFiles,
  context: SpliceContext,
): Promise<string> {
  const body = await partialFiles.read(reference.name);
  if (body !== undefined) return body;
  const known = (await partialFiles.list()).map((name) => writtenOf({ name }));
  return failAt(
    tag,
    context,
    `Partial file ${partialFilePath(reference.name)} not found for file="${writtenOf(reference)}"${didYouMean(writtenOf(reference), known)}`,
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

/** The fragment as the page writes it: from the project root. */
function writtenOf(reference: PartialReference): string {
  return `/${partialFilePath(reference.name)}`;
}
