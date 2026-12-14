import type {
  Nodes,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
} from "mdast";
import type { MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import { visit } from "unist-util-visit";

/**
 * MDX turns a paragraph holding only JSX into block JSX, and marks JSX as
 * hand-written so a component map never replaces it, in its
 * `remarkMarkAndUnravel` — which runs before every `remarkPlugins` entry
 * (`@mdx-js/mdx` `lib/core.js`) and so never sees nodes a plugin splices in.
 * This applies the same rule to them; without it a one-line `<Note>x</Note>`
 * in a spliced snippet or fragment renders inside a `<p>`.
 *
 * @example
 * unravelJsxParagraphs(parse("<Note>x</Note>").children);
 * // → [{ type: "mdxJsxFlowElement", name: "Note", … }]
 */
export function unravelJsxParagraphs(
  nodes: Root["children"],
): Root["children"] {
  const root: Root = { type: "root", children: nodes };
  visit(root, (node, index, parent) => {
    if (isJsxElement(node)) node.data = { ...node.data, _mdxExplicitJsx: true };
    if (node.type !== "paragraph" || !holdsOnlyJsx(node)) return;
    if (parent === undefined || index === undefined) return;
    parent.children.splice(
      index,
      1,
      ...node.children.filter(isContent).map(asFlow),
    );
    return index;
  });
  return root.children;
}

function isJsxElement(
  node: Nodes,
): node is MdxJsxFlowElement | MdxJsxTextElement {
  return node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement";
}

function holdsOnlyJsx(paragraph: Paragraph): boolean {
  const content = paragraph.children.filter(isContent);
  if (content.length === 0) return false;
  return content.every(
    (child) =>
      child.type === "mdxJsxTextElement" || child.type === "mdxTextExpression",
  );
}

/** HTML whitespace (https://infra.spec.whatwg.org/#ascii-whitespace) is no content. */
function isContent(node: PhrasingContent): boolean {
  return !(node.type === "text" && /^[\t\n\f\r ]*$/.test(node.value));
}

/** Only JSX and expressions reach here, so the block form holds the same fields. */
function asFlow(node: PhrasingContent): RootContent {
  if (node.type === "mdxJsxTextElement") {
    return { ...node, type: "mdxJsxFlowElement" } as RootContent;
  }
  return { ...node, type: "mdxFlowExpression" } as RootContent;
}
