import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./field";
import { fieldBox } from "./field-surface";

/** The utilities every bordered control box wears, whatever its site adds. */
const CHROME = [
  "rounded-md",
  "border",
  "border-input",
  "bg-field",
  "text-sm",
  "text-foreground",
];

function classesOf(value: string): string[] {
  return value.split(/\s+/).filter(Boolean);
}

describe("fieldBox", () => {
  it("owns the control box chrome — radius, border, field background and text", () => {
    expect(classesOf(fieldBox())).toEqual(expect.arrayContaining(CHROME));
  });

  it("keeps a site's own layout utilities beside the chrome", () => {
    const merged = classesOf(
      fieldBox("h-7 w-full px-1.5 placeholder:opacity-60"),
    );

    expect(merged).toEqual(
      expect.arrayContaining([
        ...CHROME,
        "h-7",
        "w-full",
        "px-1.5",
        "placeholder:opacity-60",
      ]),
    );
  });
});

describe("Input", () => {
  it("renders a native input wearing the control box and the caller's utilities", () => {
    const { container } = render(<Input aria-label="Amount" className="h-7" />);
    const input = container.querySelector("input");

    expect(input).not.toBeNull();
    expect(input).toHaveClass("h-7", ...CHROME);
  });
});
