import { describe, expect, it } from "vitest";
import {
  PAGE_COMPONENT_TAGS,
  PAGE_ELEMENT_TAGS,
  PAGE_WIDGET_TAGS,
} from "./page-tags.js";

describe("the built-in page tag lists", () => {
  it("names every tag once across both lists", () => {
    expect(PAGE_COMPONENT_TAGS).toHaveLength(
      PAGE_ELEMENT_TAGS.length + PAGE_WIDGET_TAGS.length,
    );
    expect(new Set(PAGE_COMPONENT_TAGS).size).toBe(PAGE_COMPONENT_TAGS.length);
  });

  it("keeps element overrides lowercase and page tags PascalCase", () => {
    expect(
      PAGE_ELEMENT_TAGS.filter((tag) => tag !== tag.toLowerCase()),
    ).toEqual([]);
    expect(
      PAGE_WIDGET_TAGS.filter((tag) => !/^[A-Z][A-Za-z0-9]*$/.test(tag)),
    ).toEqual([]);
  });

  it("keeps a name out of both lists at once", () => {
    const elementTags = new Set<string>(PAGE_ELEMENT_TAGS);
    expect(PAGE_WIDGET_TAGS.filter((tag) => elementTags.has(tag))).toEqual([]);
  });
});
