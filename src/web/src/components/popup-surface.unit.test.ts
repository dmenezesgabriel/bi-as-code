import { describe, expect, it } from "vitest";
import { popupSurface } from "./popup-surface";

/** The utilities every portalized popup surface wears, whatever its site adds. */
const CHROME = [
  "rounded-md",
  "border",
  "border-input",
  "bg-popover",
  "text-sm",
  "text-foreground",
  "shadow-elevation-3",
];

function classesOf(value: string): string[] {
  return value.split(/\s+/).filter(Boolean);
}

describe("popupSurface", () => {
  it("owns the popup chrome — radius, border, popover background, text and elevation", () => {
    expect(classesOf(popupSurface())).toEqual(expect.arrayContaining(CHROME));
  });

  it("enters once from CSS @starting-style, never from a re-applied data attribute", () => {
    const classes = classesOf(popupSurface());

    expect(classes).toContain("starting:scale-95");
    expect(classes.some((c) => c.startsWith("data-starting-style:"))).toBe(
      false,
    );
    expect(classes).toEqual(
      expect.arrayContaining([
        "data-ending-style:scale-95",
        "data-ending-style:opacity-0",
      ]),
    );
  });

  it("keeps a site's own layout utilities beside the chrome", () => {
    const merged = classesOf(
      popupSurface("w-56 overflow-hidden min-w-40 py-1 outline-none"),
    );

    expect(merged).toEqual(
      expect.arrayContaining([
        ...CHROME,
        "w-56",
        "overflow-hidden",
        "min-w-40",
        "py-1",
        "outline-none",
      ]),
    );
  });
});
