import { describe, expect, it } from "vitest";
import { PAGE_COMPONENT_TAGS } from "@contract/page-tags";
import { mdxComponents } from "./mdx-components";

describe("mdxComponents", () => {
  it("resolves every built-in page tag to a component", () => {
    const unresolved = PAGE_COMPONENT_TAGS.filter(
      (tag) => mdxComponents[tag] === undefined,
    );

    expect(unresolved).toEqual([]);
  });

  it("carries no key the built-in tag list does not name", () => {
    expect(Object.keys(mdxComponents).sort()).toEqual(
      [...PAGE_COMPONENT_TAGS].sort(),
    );
  });
});
