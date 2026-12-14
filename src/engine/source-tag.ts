import type { Nodes } from "mdast";
import { visit } from "unist-util-visit";

/**
 * The data key a spliced node carries: the project-root path of the
 * fragment it was written in. A page's own nodes carry none, so reading it
 * falls back to the page.
 */
const SOURCE_FILE = "biacSourceFile";

/**
 * Tags every node of a fragment's tree with the fragment's path, so a
 * compile error raised later names the file the author actually wrote the
 * line in: the page's error surface reports one file, and a fragment's
 * nodes keep their own line numbers.
 *
 * @example
 * tagSource(root, "partials/note.md");
 * sourceOf(root.children[0]!); // → "partials/note.md"
 */
export function tagSource(tree: Nodes, file: string): void {
  visit(tree, (node) => {
    // mdast types each node's `data` as its own closed shape, so the tag
    // travels through one cast rather than an augmentation per node type.
    const data = (node.data ?? {}) as Record<string, unknown>;
    node.data = { ...data, [SOURCE_FILE]: file } as typeof node.data;
  });
}

/**
 * The fragment a node was spliced from, or `undefined` for the page's own.
 *
 * @example
 * sourceOf(pageNode); // → undefined
 */
export function sourceOf(node: Nodes): string | undefined {
  const tagged = (node.data as Record<string, unknown> | undefined)?.[
    SOURCE_FILE
  ];
  return typeof tagged === "string" ? tagged : undefined;
}
