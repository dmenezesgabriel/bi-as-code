import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PAGE_WIDGET_TAGS } from "../contract/page-tags.js";
import {
  isPageTagName,
  pageTagFault,
  pageTagVocabulary,
} from "./page-tag-vocabulary.js";

/**
 * The vocabulary is what the compile holds a page's tags to, so three rules
 * hold for every project, not just the fixture: every name it offers is a name
 * a component file could carry, a name it holds never faults, and a page tag
 * it does not hold always does — naming the tag, and suggesting only a name
 * the vocabulary can supply.
 */

const pageTag = fc.stringMatching(/^[A-Z][A-Za-z0-9]{0,8}$/);
const components = fc.uniqueArray(pageTag, { maxLength: 5 });

describe("the vocabulary a page is held to", () => {
  it("offers only names that are page tag names", () => {
    fc.assert(
      fc.property(components, (names) => {
        const vocabulary = pageTagVocabulary(names);

        expect(vocabulary.filter((tag) => !isPageTagName(tag))).toEqual([]);
        expect(vocabulary).toHaveLength(
          PAGE_WIDGET_TAGS.length + 1 + names.length,
        );
      }),
    );
  });

  it("faults exactly the page tag names it does not hold", () => {
    fc.assert(
      fc.property(components, pageTag, (names, name) => {
        const vocabulary = pageTagVocabulary(names);

        expect(pageTagFault(name, vocabulary) === undefined).toBe(
          vocabulary.includes(name),
        );
      }),
    );
  });

  it("names the tag it refuses and suggests only a name it holds", () => {
    fc.assert(
      fc.property(components, pageTag, (names, name) => {
        const vocabulary = pageTagVocabulary(names);
        const fault = pageTagFault(name, vocabulary);

        if (fault === undefined) return;
        expect(fault).toContain(`<${name}>`);
        const suggestion = /did you mean ([A-Za-z0-9]+)\?/.exec(fault)?.[1];
        if (suggestion !== undefined) expect(vocabulary).toContain(suggestion);
      }),
    );
  });
});
