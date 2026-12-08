import { describe, it } from "vitest";
import { buttonSurface } from "./button-surface";
import {
  assertKeepsSiteUtilities,
  assertOverridesSurfaceUtility,
} from "../lib/surface-merge.test-helper";

/**
 * A header button adds its own place in the row (a margin, a floating
 * position, the open-popup face) and may override one of the surface's own
 * utilities; the merge, not the site, decides that. The invariants are
 * stated over generated site utilities rather than over the four sites
 * that exist today.
 */
/** One token per CSS property group, so a generated combination cannot
 * collapse against itself — the override cases below are the ones that test
 * a collision, with the same group named on both sides. */
const LAYOUT_EXTRAS = [
  "flex",
  "relative",
  "ml-2",
  "w-56",
  "min-w-40",
  "z-50",
  "shrink-0",
  "rotate-90",
  "data-[popup-open]:bg-accent",
];

/** One override per surface utility group, and the token it must replace. */
const GHOST_OVERRIDES: readonly (readonly [extra: string, replaced: string])[] =
  [
    ["rounded-md", "rounded-sm"],
    ["p-2", "p-1.5"],
    ["text-foreground", "text-muted-foreground"],
    ["hover:bg-card", "hover:bg-accent"],
    ["hover:text-foreground", "hover:text-accent-foreground"],
  ];

/** The icon variant owns the square geometry and the disabled face too. */
const ICON_OVERRIDES: readonly (readonly [extra: string, replaced: string])[] =
  [
    ...GHOST_OVERRIDES,
    ["size-4", "size-6"],
    ["disabled:opacity-50", "disabled:opacity-40"],
  ];

describe("buttonSurface merge invariants", () => {
  it.each(["ghost", "icon"] as const)(
    "keeps every non-conflicting site utility, exactly once (%s)",
    (variant) => {
      assertKeepsSiteUtilities(
        (className) => buttonSurface(variant, className),
        LAYOUT_EXTRAS,
      );
    },
  );

  it("lets a ghost site override one surface utility without emitting either twice", () => {
    assertOverridesSurfaceUtility(
      (className) => buttonSurface("ghost", className),
      GHOST_OVERRIDES,
    );
  });

  it("lets an icon site override one surface utility without emitting either twice", () => {
    assertOverridesSurfaceUtility(
      (className) => buttonSurface("icon", className),
      ICON_OVERRIDES,
    );
  });
});
