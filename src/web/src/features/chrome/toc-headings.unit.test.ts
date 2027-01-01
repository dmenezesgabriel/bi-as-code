import { describe, expect, it } from "vitest";
import { collectTocHeadings, pickActiveHeadingId } from "./toc-headings";

function article(html: string): HTMLElement {
  const el = document.createElement("article");
  // Unit-test helper turns fixed fixture markup into a DOM tree, never page input.
  // nosemgrep: javascript.browser.security.insecure-document-method, javascript.browser.security.insecure-innerhtml
  el.innerHTML = html;
  return el;
}

describe("collectTocHeadings", () => {
  it("collects h2 and h3 in document order with text and level", () => {
    const root = article(
      "<h1>Title</h1><h2>Alpha</h2><p>x</p><h3>Beta</h3><h4>Deep</h4><h2>Gamma</h2>",
    );

    const headings = collectTocHeadings(root);

    expect(headings.map((h) => [h.level, h.text])).toEqual([
      [2, "Alpha"],
      [3, "Beta"],
      [2, "Gamma"],
    ]);
  });

  it("slugs ids: lowercase, punctuation stripped, whitespace and underscores folded to dashes", () => {
    const root = article(
      "<h2>Hello, World!</h2><h2>a &amp; b</h2><h2>some_thing here</h2>",
    );

    const headings = collectTocHeadings(root);

    expect(headings.map((h) => h.id)).toEqual([
      "hello-world",
      "a-b",
      "some-thing-here",
    ]);
    expect(root.querySelector("h2")?.getAttribute("id")).toBe("hello-world");
  });

  it("skips widget-chrome headings marked with data-slot", () => {
    const root = article(
      '<h2>Section</h2><h3 data-slot="accordion-header"><button>Item title</button></h3><h3>Sub</h3>',
    );

    const headings = collectTocHeadings(root);

    expect(headings.map((h) => h.text)).toEqual(["Section", "Sub"]);
    expect(root.querySelector("[data-slot]")?.getAttribute("id")).toBeNull();
  });

  it("dedupes identical slugs with -1/-2 suffixes", () => {
    const root = article("<h2>Repeat</h2><h2>Repeat</h2><h2>Repeat</h2>");

    const headings = collectTocHeadings(root);

    expect(headings.map((h) => h.id)).toEqual([
      "repeat",
      "repeat-1",
      "repeat-2",
    ]);
  });

  it("keeps an existing id and reserves it against later slugs", () => {
    const root = article('<h2 id="custom">X</h2><h2>custom</h2>');

    const headings = collectTocHeadings(root);

    expect(headings.map((h) => h.id)).toEqual(["custom", "custom-1"]);
  });

  it("skips headings with no text", () => {
    const root = article("<h2></h2><h2>Kept</h2>");

    const headings = collectTocHeadings(root);

    expect(headings.map((h) => h.id)).toEqual(["kept"]);
  });
});

describe("pickActiveHeadingId", () => {
  it("returns the last heading still above the viewport center", () => {
    const headings = [
      { id: "a", top: -10, scrollMarginTop: 0 },
      { id: "b", top: 100, scrollMarginTop: 0 },
      { id: "c", top: 700, scrollMarginTop: 0 },
    ];

    expect(pickActiveHeadingId(headings, "", 768)).toBe("b");
  });

  it("lights the first heading while every heading is still below the center", () => {
    const headings = [
      { id: "a", top: 700, scrollMarginTop: 0 },
      { id: "b", top: 900, scrollMarginTop: 0 },
    ];

    expect(pickActiveHeadingId(headings, "", 768)).toBe("a");
  });

  it("returns null when the page has no headings", () => {
    expect(pickActiveHeadingId([], "", 768)).toBeNull();
  });

  it("prefers the hash-matched heading sitting within 40px of its scroll margin", () => {
    const headings = [
      { id: "a", top: -100, scrollMarginTop: 0 },
      { id: "b", top: 100, scrollMarginTop: 0 },
      { id: "c", top: 20, scrollMarginTop: 0 },
    ];

    expect(pickActiveHeadingId(headings, "#c", 768)).toBe("c");
  });

  it("falls back to the center rule when the hash match is below its landing band", () => {
    const headings = [
      { id: "a", top: -500, scrollMarginTop: 0 },
      { id: "b", top: -100, scrollMarginTop: 0 },
      { id: "c", top: 600, scrollMarginTop: 0 },
    ];

    expect(pickActiveHeadingId(headings, "#c", 768)).toBe("b");
  });

  it("matches an encoded hash against a non-slug id", () => {
    const headings = [{ id: "Section One", top: 20, scrollMarginTop: 0 }];

    expect(pickActiveHeadingId(headings, "#Section%20One", 768)).toBe(
      "Section One",
    );
  });

  it("lights a hash heading that landed exactly at its scroll margin", () => {
    const headings = [
      { id: "a", top: -400, scrollMarginTop: 136 },
      { id: "b", top: 136, scrollMarginTop: 136 },
      { id: "c", top: 300, scrollMarginTop: 136 },
    ];

    expect(pickActiveHeadingId(headings, "#b", 1400)).toBe("b");
  });

  it("lights a hash heading landed at a smaller margin, as in the editor pane", () => {
    const headings = [
      { id: "a", top: -400, scrollMarginTop: 88 },
      { id: "b", top: 88, scrollMarginTop: 88 },
      { id: "c", top: 250, scrollMarginTop: 88 },
    ];

    expect(pickActiveHeadingId(headings, "#b", 1400)).toBe("b");
  });

  it("ignores the hash once its heading scrolls above its scroll margin", () => {
    const headings = [
      { id: "a", top: -400, scrollMarginTop: 136 },
      { id: "b", top: 20, scrollMarginTop: 136 },
      { id: "c", top: 300, scrollMarginTop: 136 },
    ];

    expect(pickActiveHeadingId(headings, "#b", 1400)).toBe("c");
  });

  it("ignores the hash while its heading sits 40px or more below its scroll margin", () => {
    const headings = [
      { id: "a", top: -400, scrollMarginTop: 136 },
      { id: "b", top: 176, scrollMarginTop: 136 },
      { id: "c", top: 300, scrollMarginTop: 136 },
    ];

    expect(pickActiveHeadingId(headings, "#b", 1400)).toBe("c");
  });
});
