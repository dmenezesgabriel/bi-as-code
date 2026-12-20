import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageBreak } from "./page-break";

describe("PageBreak", () => {
  it("marks the point with an empty, non-announced block", () => {
    const { container } = render(<PageBreak />);

    const marker = container.querySelector("[data-page-break]");
    expect(marker).toBeInTheDocument();
    expect(marker).toHaveAttribute("aria-hidden", "true");
    expect(marker).toBeEmptyDOMElement();
  });
});
