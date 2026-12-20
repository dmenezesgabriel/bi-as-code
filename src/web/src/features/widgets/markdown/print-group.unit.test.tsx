import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrintGroup } from "./print-group";

describe("PrintGroup", () => {
  it("renders its children in a group that keeps them on one sheet", () => {
    render(
      <PrintGroup>
        <p>chart and its note</p>
      </PrintGroup>,
    );

    const group = screen.getByText("chart and its note").parentElement!;
    expect(group.className).toContain("break-inside-avoid");
    expect(group.className).not.toContain("print:hidden");
  });

  it("keeps the group off paper when hide is set", () => {
    render(
      <PrintGroup hide>
        <p>raw rows</p>
      </PrintGroup>,
    );

    const group = screen.getByText("raw rows").parentElement!;
    expect(group.className).toContain("print:hidden");
  });
});
