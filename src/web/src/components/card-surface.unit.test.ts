import { describe, expect, it } from "vitest";
import { classesOf } from "../lib/surface-merge.test-helper";
import { cardSurface } from "./card-surface";

describe("cardSurface", () => {
  it("owns the card face — radius, border, card background and elevation", () => {
    expect(classesOf(cardSurface("card"))).toEqual(
      expect.arrayContaining([
        "rounded-lg",
        "border",
        "border-card-border",
        "bg-card",
        "shadow-elevation-1",
      ]),
    );
  });

  it("owns the well face — the same box on the inset tint, without the lift", () => {
    const classes = classesOf(cardSurface("well"));

    expect(classes).toEqual(
      expect.arrayContaining([
        "rounded-lg",
        "border",
        "border-card-border",
        "bg-accent",
      ]),
    );
    expect(classes).not.toContain("shadow-elevation-1");
  });

  it("keeps a site's own utilities and lets it override one surface utility", () => {
    const classes = classesOf(cardSurface("card", "rounded-md px-4 py-2"));

    expect(classes).toEqual(
      expect.arrayContaining(["bg-card", "shadow-elevation-1", "px-4", "py-2"]),
    );
    expect(classes).toContain("rounded-md");
    expect(classes).not.toContain("rounded-lg");
  });
});
