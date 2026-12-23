import { describe, expect, it } from "vitest";
import { PAGE_WIDGET_TAGS } from "../contract/page-tags.js";
import {
  PARTIAL_TAG,
  isPageTagName,
  pageTagFault,
  pageTagVocabulary,
} from "./page-tag-vocabulary.js";

describe("what a page tag may be called", () => {
  it("accepts a capital letter followed by letters or digits", () => {
    const refused = ["KpiCard", "A", "KpiCard2"].filter(
      (name) => !isPageTagName(name),
    );

    expect(refused).toEqual([]);
  });

  it("refuses a name a component file could not be called", () => {
    const accepted = ["kpiCard", "kpi_card", "Kpi-Card", "Foo.Bar", ""].filter(
      isPageTagName,
    );

    expect(accepted).toEqual([]);
  });
});

describe("the tags a page may write", () => {
  it("offers every built-in widget, Partial, then the project's components", () => {
    expect(pageTagVocabulary(["KpiCard", "RevenueSpark"])).toEqual([
      ...PAGE_WIDGET_TAGS,
      PARTIAL_TAG,
      "KpiCard",
      "RevenueSpark",
    ]);
  });
});

describe("a tag no page tag list holds", () => {
  it("is no fault when the vocabulary holds it", () => {
    expect(
      pageTagFault("KpiCard", pageTagVocabulary(["KpiCard"])),
    ).toBeUndefined();
  });

  it("is no fault for an HTML element or a name that is not a page tag", () => {
    const vocabulary = pageTagVocabulary(["KpiCard"]);
    const faults = ["div", "Kpi-Card", "Foo.Bar", "svg:path"].map((name) =>
      pageTagFault(name, vocabulary),
    );

    expect(faults).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("names the tag and the closest component a page may have meant", () => {
    expect(pageTagFault("KpiKard", pageTagVocabulary(["KpiCard"]))).toBe(
      "<KpiKard>: unknown page tag, expected a built-in tag or a component file in components/ (did you mean KpiCard?)",
    );
  });

  it("suggests a built-in tag as readily as a component", () => {
    expect(pageTagFault("BigValu", pageTagVocabulary([]))).toBe(
      "<BigValu>: unknown page tag, expected a built-in tag or a component file in components/ (did you mean BigValue?)",
    );
  });

  it("suggests nothing when no page tag is close", () => {
    expect(pageTagFault("Zzzz", pageTagVocabulary(["KpiCard"]))).toBe(
      "<Zzzz>: unknown page tag, expected a built-in tag or a component file in components/",
    );
  });

  it("never suggests an element override a page does not write as a tag", () => {
    expect(pageTagFault("Pre", pageTagVocabulary([]))).not.toContain(
      "did you mean",
    );
  });
});
