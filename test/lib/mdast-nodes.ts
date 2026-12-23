import type { Nodes } from "mdast";

/**
 * Visits every node of a tree, depth first, in document order — what a test
 * asserts over when the artifact is a tree rather than a string.
 *
 * @example
 * walkNodes(parse("## Hi"), (node) => node.type); // "root", "heading", "text"
 */
export function walkNodes(node: Nodes, visit: (node: Nodes) => void): void {
  visit(node);
  if (!("children" in node)) return;
  for (const child of node.children as Nodes[]) walkNodes(child, visit);
}
