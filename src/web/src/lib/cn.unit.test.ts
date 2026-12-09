import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("merges conditional class names", () => {
    const hide = false;
    expect(cn("px-2", hide && "hidden", "py-1")).toBe("px-2 py-1");
  });

  it("de-duplicates conflicting Tailwind utilities, last wins", () => {
    expect(cn("px-2 px-4")).toBe("px-4");
  });

  it("knows the theme's measure as a max-width step, last wins", () => {
    expect(cn("max-w-measure", "max-w-none")).toBe("max-w-none");
  });

  it("knows the elevation steps as shadow sizes, last wins", () => {
    expect(cn("shadow-elevation-1", "shadow-sm")).toBe("shadow-sm");
    expect(cn("shadow-sm", "shadow-elevation-2")).toBe("shadow-elevation-2");
    expect(cn("shadow-elevation-1", "shadow-none")).toBe("shadow-none");
  });

  it("knows the Fibonacci text steps as font sizes, last wins", () => {
    expect(cn("text-display", "text-lg")).toBe("text-lg");
    expect(cn("text-lg", "text-heading")).toBe("text-heading");
  });

  it("keeps a Fibonacci font size and a text colour apart", () => {
    expect(cn("text-display", "text-foreground")).toBe(
      "text-display text-foreground",
    );
  });

  it("knows the Fibonacci spacing steps as margins, last wins", () => {
    expect(cn("mt-major-section-gap", "mt-4")).toBe("mt-4");
    expect(cn("mb-block-gap", "mb-0")).toBe("mb-0");
  });
});
