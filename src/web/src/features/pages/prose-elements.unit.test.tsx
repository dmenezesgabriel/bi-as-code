import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  ProseBlockquote,
  ProseH1,
  ProseH2,
  ProseH3,
  ProseH4,
  ProseH5,
  ProseH6,
  ProseImage,
  ProseLink,
  ProseOrderedList,
  ProseParagraph,
  ProseTable,
  ProseTd,
  ProseTh,
  ProseUnorderedList,
} from "./prose-elements";
import { renderWithRouter } from "../chrome/router-harness";

const headings = [
  [1, ProseH1],
  [2, ProseH2],
  [3, ProseH3],
  [4, ProseH4],
  [5, ProseH5],
  [6, ProseH6],
] as const;

describe("prose headings", () => {
  it.each(headings)("renders a level-%i heading", (level, Heading) => {
    // Arrange / Act
    render(<Heading>Orders</Heading>);

    // Assert
    expect(
      screen.getByRole("heading", { level, name: "Orders" }),
    ).toBeVisible();
  });

  it.each(headings)(
    "sets a level-%i heading in the brand heading font",
    (level, Heading) => {
      render(<Heading>Orders</Heading>);

      expect(screen.getByRole("heading", { level })).toHaveClass(
        "font-heading",
      );
    },
  );

  it("keeps an author id so the ToC can link to it", () => {
    render(<ProseH2 id="revenue">Revenue</ProseH2>);

    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute(
      "id",
      "revenue",
    );
  });

  it("gives each level a distinct type scale", () => {
    render(
      <>
        <ProseH1>One</ProseH1>
        <ProseH2>Two</ProseH2>
        <ProseH3>Three</ProseH3>
      </>,
    );

    const classes = screen
      .getAllByRole("heading")
      .map((heading) => heading.className);
    expect(new Set(classes).size).toBe(3);
  });

  it.each([
    [1, ProseH1, "text-display"],
    [2, ProseH2, "text-heading"],
    [3, ProseH3, "text-subheading"],
    [4, ProseH4, "text-body"],
    [5, ProseH5, "text-body"],
    [6, ProseH6, "text-body"],
  ] as const)(
    "sets a level-%i heading on its Fibonacci type step",
    (level, Heading, step) => {
      render(<Heading>Orders</Heading>);

      expect(
        screen.getByRole("heading", { level }).className.split(" "),
      ).toContain(step);
    },
  );

  it.each([
    [ProseH1, ["mb-block-gap"]],
    [ProseH2, ["mt-major-section-gap", "mb-group-gap"]],
    [ProseH3, ["mt-section-gap", "mb-group-gap"]],
    [ProseH4, ["mt-subsection-gap", "mb-group-gap"]],
  ] as const)(
    "spaces a heading by its level on the Fibonacci spacing scale",
    (Heading, steps) => {
      render(<Heading>Revenue</Heading>);

      expect(screen.getByRole("heading").className.split(" ")).toEqual(
        expect.arrayContaining([...steps]),
      );
    },
  );
});

describe("prose paragraph", () => {
  it("renders a p that merges a caller class over its own", () => {
    const { container } = render(
      <ProseParagraph className="mb-0">Order volume.</ProseParagraph>,
    );

    const paragraph = container.querySelector("p");
    expect(paragraph).toHaveTextContent("Order volume.");
    expect(paragraph?.className.split(" ")).toContain("mb-0");
    expect(paragraph?.className.split(" ")).not.toContain("mb-block-gap");
  });

  it("sets running text on the body step of the Fibonacci type scale", () => {
    const { container } = render(
      <ProseParagraph>Order volume.</ProseParagraph>,
    );

    expect(container.querySelector("p")?.className.split(" ")).toContain(
      "text-body",
    );
  });
});

describe("prose link", () => {
  it("routes an absolute-path href through the client router", async () => {
    // Arrange / Act
    await renderWithRouter(
      <ProseLink href="/nested/page">region detail</ProseLink>,
      ["/", "/nested/page"],
      "/",
    );

    // Assert
    expect(screen.getByRole("link", { name: "region detail" })).toHaveAttribute(
      "href",
      "/nested/page/",
    );
  });

  it("keeps a heading anchor after the page's directory URL", async () => {
    // Arrange / Act
    await renderWithRouter(
      <ProseLink href="/nested/page#takeaways">takeaways</ProseLink>,
      ["/", "/nested/page"],
      "/",
    );

    // Assert
    expect(screen.getByRole("link", { name: "takeaways" })).toHaveAttribute(
      "href",
      "/nested/page/#takeaways",
    );
  });

  it("keeps a filter query after the page's directory URL", async () => {
    // Arrange / Act
    await renderWithRouter(
      <ProseLink href="/nested/page?region=West">west</ProseLink>,
      ["/", "/nested/page"],
      "/",
    );

    // Assert
    expect(screen.getByRole("link", { name: "west" })).toHaveAttribute(
      "href",
      "/nested/page/?region=West",
    );
  });

  it("renders an external href as a plain anchor", () => {
    render(<ProseLink href="https://example.com">docs</ProseLink>);

    expect(screen.getByRole("link", { name: "docs" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
  });

  it("styles internal and external links alike, underlined", async () => {
    await renderWithRouter(
      <>
        <ProseLink href="/nested/page">internal</ProseLink>
        <ProseLink href="https://example.com">external</ProseLink>
      </>,
      ["/", "/nested/page"],
      "/",
    );

    const internal = screen.getByRole("link", { name: "internal" });
    const external = screen.getByRole("link", { name: "external" });
    expect(internal.className.split(" ")).toContain("underline");
    expect(external.className).toBe(internal.className);
  });

  it("merges a caller class over its own", () => {
    render(
      <ProseLink href="https://example.com" className="no-underline">
        docs
      </ProseLink>,
    );

    const classes = screen.getByRole("link").className.split(" ");
    expect(classes).toContain("no-underline");
    expect(classes).not.toContain("underline");
  });
});

describe("prose table", () => {
  it("renders a table with header and body cells", () => {
    // Arrange / Act
    render(
      <ProseTable>
        <thead>
          <tr>
            <ProseTh>Channel</ProseTh>
          </tr>
        </thead>
        <tbody>
          <tr>
            <ProseTd>Direct</ProseTd>
          </tr>
        </tbody>
      </ProseTable>,
    );

    // Assert
    expect(screen.getByRole("table")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Channel" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "Direct" })).toBeVisible();
  });

  it("scrolls sideways inside a keyboard-focusable scroller that carries the block gap", () => {
    // Arrange / Act
    render(<ProseTable />);

    // Assert
    const scroller = screen.getByRole("table").parentElement!;
    expect(scroller).toHaveAttribute("tabindex", "0");
    expect(scroller.className.split(" ")).toEqual(
      expect.arrayContaining(["overflow-x-auto", "mb-block-gap"]),
    );
    expect(screen.getByRole("table").className.split(" ")).not.toContain(
      "mb-block-gap",
    );
  });

  it("sets its figures in tabular numerals, as a widget table does", () => {
    render(<ProseTable />);

    expect(screen.getByRole("table").className.split(" ")).toContain(
      "tabular-nums",
    );
  });

  it("keeps a GFM column alignment, which arrives as an inline style", () => {
    render(
      <table>
        <tbody>
          <tr>
            <ProseTd style={{ textAlign: "right" }}>163</ProseTd>
          </tr>
        </tbody>
      </table>,
    );

    expect(screen.getByRole("cell")).toHaveStyle({ textAlign: "right" });
  });

  it("merges a caller class over its own", () => {
    render(
      <table>
        <thead>
          <tr>
            <ProseTh className="pr-8">Orders</ProseTh>
          </tr>
        </thead>
      </table>,
    );

    const classes = screen.getByRole("columnheader").className.split(" ");
    expect(classes).toContain("pr-8");
    expect(classes).not.toContain("pr-4");
  });
});

describe("prose lists", () => {
  it.each([
    ["ul", ProseUnorderedList, "list-disc"],
    ["ol", ProseOrderedList, "list-decimal"],
  ] as const)(
    "marks each %s item and indents the markers",
    (tag, List, marker) => {
      // Arrange / Act
      const { container } = render(<List />);

      // Assert
      const classes = container.querySelector(tag)!.className.split(" ");
      expect(classes).toEqual(expect.arrayContaining([marker, "pl-6"]));
    },
  );
});

describe("prose table code", () => {
  it("keeps a code span in a cell on one line", () => {
    // Arrange / Act
    render(
      <table>
        <tbody>
          <tr>
            <ProseTd>
              <code>--cap-drop ALL</code>
            </ProseTd>
          </tr>
        </tbody>
      </table>,
    );

    // Assert
    expect(screen.getByRole("cell").className.split(" ")).toContain(
      "[&_code]:whitespace-nowrap",
    );
  });
});

describe("prose measure", () => {
  const textBlocks = [
    ["p", ProseParagraph],
    ["h2", ProseH2],
    ["ul", ProseUnorderedList],
    ["ol", ProseOrderedList],
    ["blockquote", ProseBlockquote],
  ] as const;

  it.each(textBlocks)("caps a %s at the reading measure", (tag, Block) => {
    // Arrange / Act
    const { container } = render(<Block>Order volume.</Block>);

    // Assert
    const element = container.querySelector(tag);
    expect(element?.className.split(" ")).toContain("max-w-measure");
  });

  it("leaves a table the full column", () => {
    // Arrange / Act
    const { container } = render(<ProseTable />);

    // Assert
    const table = container.querySelector("table");
    expect(table?.className).not.toContain("max-w-measure");
  });

  it("lets a caller class widen a capped block", () => {
    // Arrange / Act
    const { container } = render(
      <ProseParagraph className="max-w-none">Order volume.</ProseParagraph>,
    );

    // Assert
    const classes = container.querySelector("p")?.className.split(" ");
    expect(classes).toContain("max-w-none");
    expect(classes).not.toContain("max-w-measure");
  });
});

describe("prose image", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("serves a root-relative src from the site root by default", () => {
    // Arrange / Act
    render(<ProseImage src="/data/editor.png" alt="The editor" />);

    // Assert
    expect(screen.getByRole("img", { name: "The editor" })).toHaveAttribute(
      "src",
      "/data/editor.png",
    );
  });

  it("puts the configured base in front of a root-relative src", () => {
    // Arrange
    vi.stubEnv("BASE_URL", "/sales/");

    // Act
    render(<ProseImage src="/data/editor.png" alt="The editor" />);

    // Assert
    expect(screen.getByRole("img")).toHaveAttribute(
      "src",
      "/sales/data/editor.png",
    );
  });

  it.each([
    "https://example.com/a.png",
    "//cdn.example.com/a.png",
    "data/a.png",
  ])("leaves %s as written", (src) => {
    // Arrange
    vi.stubEnv("BASE_URL", "/sales/");

    // Act
    render(<ProseImage src={src} alt="" />);

    // Assert
    expect(screen.getByRole("presentation")).toHaveAttribute("src", src);
  });

  it("never grows past its column", () => {
    // Arrange / Act
    render(<ProseImage src="/data/a.png" alt="wide" />);

    // Assert
    expect(screen.getByRole("img")).toHaveClass("max-w-full", "h-auto");
  });
});
