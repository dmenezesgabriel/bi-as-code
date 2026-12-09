import { describe, it } from "vitest";
import { cardSurface } from "./card-surface";
import {
  assertKeepsSiteUtilities,
  assertOverridesSurfaceUtility,
} from "../lib/surface-merge.test-helper";

/**
 * A card site pads the surface, tints its text, or lays a row out inside it;
 * another may override one of the surface's own utilities — the tab
 * indicator's radius is the one that does today. The merge, not the site,
 * decides that, so the invariants are stated over generated site utilities
 * rather than over the five sites that exist now.
 */
/** One token per CSS property group, so a generated combination cannot
 * collapse against itself — the override cases below are the ones that test
 * a collision, with the same group named on both sides. */
const LAYOUT_EXTRAS = [
  "flex",
  "relative",
  "items-center",
  "justify-center",
  "w-56",
  "min-w-40",
  "overflow-hidden",
  "p-4",
  "text-muted-foreground-faded",
];

/** One override per surface utility group, and the token it must replace. */
const CARD_OVERRIDES: readonly (readonly [extra: string, replaced: string])[] =
  [
    ["rounded-md", "rounded-lg"],
    ["border-2", "border"],
    ["border-border", "border-card-border"],
    ["bg-background", "bg-card"],
    ["shadow-elevation-2", "shadow-elevation-1"],
  ];

/** The well has no elevation, so its overrides cover only what it owns. */
const WELL_OVERRIDES: readonly (readonly [extra: string, replaced: string])[] =
  [
    ["rounded-md", "rounded-lg"],
    ["border-2", "border"],
    ["border-border", "border-card-border"],
    ["bg-background", "bg-accent"],
  ];

function site(variant: "card" | "well") {
  return (className?: string): string => cardSurface(variant, className);
}

describe("cardSurface merge invariants", () => {
  it.each(["card", "well"] as const)(
    "keeps every non-conflicting site utility, exactly once (%s)",
    (variant) => {
      assertKeepsSiteUtilities(site(variant), LAYOUT_EXTRAS);
    },
  );

  it("lets a card site override one surface utility without emitting either twice", () => {
    assertOverridesSurfaceUtility(site("card"), CARD_OVERRIDES);
  });

  it("lets a well site override one surface utility without emitting either twice", () => {
    assertOverridesSurfaceUtility(site("well"), WELL_OVERRIDES);
  });
});
