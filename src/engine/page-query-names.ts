import type { Root } from "mdast";
import { visit } from "unist-util-visit";
import { blockNameOf } from "./sql-fence-meta.js";
import type { QueryFiles } from "./types.js";

/**
 * The queries a page has to offer a component's `query` attribute: every
 * named sql fence the page and its includes contributed — a component's own
 * fences already renamed for their call site — and every `queries/` file the
 * project ships, as the root path a page writes.
 */
export interface PageQueryNames {
  /** Fence names, in document order. */
  readonly blocks: readonly string[];
  /** `/queries/<path>` for each file under `queries/`. */
  readonly files: readonly string[];
}

const QUERY_FILE_EXTENSION = /\.sql$/;

/**
 * The queries one compiled page can name. Read after the include stage, so a
 * fence a partial or a component contributed is in the set: a call site may
 * legitimately hand a component a block that appears later in the page.
 *
 * @example
 * await pageQueryNames(tree, queryFiles);
 * // → { blocks: ["monthly_revenue"], files: ["/queries/sales/totals"] }
 */
export async function pageQueryNames(
  tree: Root,
  queryFiles: QueryFiles,
): Promise<PageQueryNames> {
  return { blocks: blockNames(tree), files: await queryFileNames(queryFiles) };
}

/** Every named sql fence in a compiled page, including its includes'. */
function blockNames(tree: Root): string[] {
  const names: string[] = [];
  visit(tree, "code", (node) => {
    if (node.lang !== "sql") return;
    const name = blockNameOf(node.meta);
    if (name !== undefined) names.push(name);
  });
  return names;
}

async function queryFileNames(queryFiles: QueryFiles): Promise<string[]> {
  const listed = await queryFiles.list();
  return listed.map(
    (name) => `/queries/${name.replace(QUERY_FILE_EXTENSION, "")}`,
  );
}
