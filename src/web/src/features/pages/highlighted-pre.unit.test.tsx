import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { HighlightedPre } from "./highlighted-pre";

/** A `pre` as the page compile emits a highlighted fence. */
function highlightedPre(code: string) {
  return (
    <HighlightedPre
      className="shiki biac-tokens"
      style={{
        backgroundColor: "var(--shiki-background)",
        color: "var(--shiki-foreground)",
      }}
    >
      <code className="language-sql">
        <span className="line">
          <span style={{ color: "var(--shiki-token-keyword)" }}>{code}</span>
        </span>
      </code>
    </HighlightedPre>
  );
}

describe("HighlightedPre", () => {
  it("wraps a highlighted fence in a keyboard-focusable horizontal scroller", () => {
    const { container } = render(highlightedPre("select"));

    const pre = container.querySelector("pre.shiki");
    const scroller = pre?.parentElement;
    expect(scroller).toHaveAttribute("tabindex", "0");
    expect(scroller).toHaveClass("overflow-x-auto");
  });

  it("sets a highlighted fence on the muted, rounded, small-type surface", () => {
    const { container } = render(highlightedPre("select"));

    const scroller = container.querySelector("pre.shiki")?.parentElement;
    expect(scroller).toHaveClass("bg-muted", "rounded-md", "text-sm");
  });

  it("keeps the compiled token markup and its css variables as they arrived", () => {
    const { container } = render(highlightedPre("select"));

    const pre = container.querySelector("pre.shiki");
    const token = pre?.querySelector('span[style*="--shiki-token-"]');
    expect(pre).toHaveTextContent("select");
    expect(pre?.getAttribute("style")).toContain("var(--shiki-background)");
    expect(token).not.toBeNull();
  });

  it("keeps a named block's meta and flags on the code element", () => {
    // compile-page emits these as hast properties on the code element; the
    // client reads them back to run the named query.
    const fence = { meta: "orders", echo: "", display: "" };
    const { container } = render(
      <HighlightedPre className="shiki biac-tokens">
        <code className="language-sql" {...fence}>
          <span className="line">select 1</span>
        </code>
      </HighlightedPre>,
    );

    const code = container.querySelector("code");
    expect(code).toHaveAttribute("meta", "orders");
    expect(code).toHaveAttribute("echo", "");
    expect(code).toHaveAttribute("display", "");
  });

  it("makes an unhighlighted pre its own keyboard-focusable horizontal scroller", () => {
    const { container } = render(
      <HighlightedPre>
        <code className="language-not-a-real-lang">x = 1</code>
      </HighlightedPre>,
    );

    const pre = container.querySelector("pre");
    expect(pre).toHaveAttribute("tabindex", "0");
    expect(pre).toHaveClass(
      "overflow-x-auto",
      "bg-muted",
      "rounded-md",
      "text-sm",
    );
    expect(pre).toHaveClass("px-4", "py-3");
  });

  it("leaves an unhighlighted fence's content untouched", () => {
    const { container } = render(
      <HighlightedPre>
        <code className="language-not-a-real-lang">x = 1</code>
      </HighlightedPre>,
    );

    expect(container.querySelector(".shiki")).toBeNull();
    expect(container.querySelector("pre > code")).toHaveTextContent("x = 1");
  });

  it("renders a pre whose code child has no language class unchanged", () => {
    const { container } = render(
      <HighlightedPre>
        <code>plain block</code>
      </HighlightedPre>,
    );

    expect(container.querySelector(".shiki")).toBeNull();
    expect(container.querySelector("pre > code")).toHaveTextContent(
      "plain block",
    );
  });

  it("passes through non-element children", () => {
    const { container } = render(<HighlightedPre>just text</HighlightedPre>);

    expect(container.querySelector("pre")).toHaveTextContent("just text");
    expect(container.querySelector(".shiki")).toBeNull();
  });
});
