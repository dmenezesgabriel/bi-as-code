import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fieldBox } from "./field-surface";

/**
 * A site must be able to change one of the box's own utilities (the toggle
 * row is the same box with `shadow-xs`, the date range's popup fields a
 * shorter height) and to add any layout of its own without either being
 * emitted twice. The merge, not the site, is what decides that — so the
 * invariant is stated over arbitrary site utilities rather than over the
 * eight sites that exist today.
 */
/** One token per CSS property group, so a generated combination cannot
 * collapse against itself — the override case below is the one that tests a
 * collision, with the same group named on both sides. */
const LAYOUT_EXTRAS = [
  "flex",
  "w-full",
  "h-7",
  "min-h-9",
  "items-center",
  "justify-between",
  "gap-2",
  "px-2",
  "py-1",
  "truncate",
  "cursor-default",
  "select-none",
  "shadow-xs",
  "placeholder:text-muted-foreground-faded",
  "disabled:cursor-not-allowed",
  "disabled:opacity-60",
  "focus-ring-within",
];

/** One override per box utility group, and the token it must replace. */
const OVERRIDES: readonly [extra: string, replaced: string][] = [
  ["rounded-lg", "rounded-md"],
  ["border-2", "border"],
  ["border-hairline", "border-input"],
  ["bg-card", "bg-field"],
  ["text-base", "text-sm"],
  ["text-muted-foreground", "text-foreground"],
];

function classes(value: string): string[] {
  return value.split(/\s+/).filter(Boolean);
}

describe("fieldBox merge invariants", () => {
  it("keeps every non-conflicting site utility, exactly once", () => {
    fc.assert(
      fc.property(fc.subarray(LAYOUT_EXTRAS), (extras) => {
        const merged = classes(fieldBox(extras.join(" ")));

        expect(new Set(merged).size).toBe(merged.length);
        for (const extra of extras) expect(merged).toContain(extra);
      }),
    );
  });

  it("lets a site override one box utility without emitting either twice", () => {
    fc.assert(
      fc.property(fc.constantFrom(...OVERRIDES), ([extra, replaced]) => {
        const merged = classes(fieldBox(extra));

        expect(merged).toContain(extra);
        expect(merged).not.toContain(replaced);
        expect(new Set(merged).size).toBe(merged.length);
      }),
    );
  });
});
