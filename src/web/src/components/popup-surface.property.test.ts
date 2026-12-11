import { describe, it } from "vitest";
import { popupSurface } from "./popup-surface";
import {
  assertKeepsSiteUtilities,
  assertOverridesSurfaceUtility,
} from "../lib/surface-merge.test-helper";

/**
 * A popup site widens the surface to its anchor, clips its rounded corners,
 * pads a menu and suppresses its own outline; another may override one of
 * the surface's own utilities. The merge, not the site, decides that — so
 * the invariant is stated over arbitrary site utilities rather than over
 * the three sites that exist today.
 */
/** One token per CSS property group, so a generated combination cannot
 * collapse against itself — the override case below is the one that tests a
 * collision, with the same group named on both sides. */
const LAYOUT_EXTRAS = [
  "flex",
  "w-56",
  "min-w-40",
  "overflow-hidden",
  "overflow-y-auto",
  "py-1",
  "px-3",
  "max-h-96",
  "outline-none",
  "cursor-default",
  "select-none",
  "overscroll-contain",
  "data-empty:p-0",
];

/** One override per surface utility group, and the token it must replace. */
const OVERRIDES: readonly [extra: string, replaced: string][] = [
  ["rounded-lg", "rounded-md"],
  ["border-2", "border"],
  ["border-border", "border-input"],
  ["bg-card", "bg-popover"],
  ["text-base", "text-sm"],
  ["text-muted-foreground", "text-foreground"],
  ["shadow-elevation-2", "shadow-elevation-3"],
  ["transition-none", "transition-[opacity,scale]"],
];

describe("popupSurface merge invariants", () => {
  it("keeps every non-conflicting site utility, exactly once", () => {
    assertKeepsSiteUtilities(popupSurface, LAYOUT_EXTRAS);
  });

  it("lets a site override one surface utility without emitting either twice", () => {
    assertOverridesSurfaceUtility(popupSurface, OVERRIDES);
  });
});
