import { createProcessor } from "@mdx-js/mdx";
import type { Root } from "mdast";
import { describe, expect, it } from "vitest";
import { pageQueryNames } from "./page-query-names.js";
import { NO_QUERY_FILES } from "./query-files.js";
import type { QueryFiles } from "./types.js";

const processor = createProcessor({ format: "mdx" });

/** A page body as the compile has it after the include stage. */
function treeOf(source: string): Root {
  return processor.parse(source) as Root;
}

/** The project's `queries/` directory, held in memory. */
function queryFiles(listed: readonly string[]): QueryFiles {
  return { read: async () => undefined, list: async () => [...listed] };
}

describe("the queries a page can name", () => {
  it("reads every named fence's first token", () => {
    const tree = treeOf(
      [
        "```sql monthly_revenue",
        "select 1",
        "```",
        "",
        "```sql totals echo display",
        "select 2",
        "```",
        "",
      ].join("\n"),
    );

    return expect(pageQueryNames(tree, NO_QUERY_FILES)).resolves.toEqual({
      blocks: ["monthly_revenue", "totals"],
      files: [],
    });
  });

  it("skips a fence with no name and a fence that is not sql", () => {
    const tree = treeOf(
      ["```sql", "select 1", "```", "", "```text orders", "x", "```", ""].join(
        "\n",
      ),
    );

    return expect(pageQueryNames(tree, NO_QUERY_FILES)).resolves.toEqual({
      blocks: [],
      files: [],
    });
  });

  it("names a query file the way a page writes it", () => {
    const tree = treeOf("# A page\n");

    return expect(
      pageQueryNames(tree, queryFiles(["totals.sql", "sales/west.sql"])),
    ).resolves.toEqual({
      blocks: [],
      files: ["/queries/totals", "/queries/sales/west"],
    });
  });
});
