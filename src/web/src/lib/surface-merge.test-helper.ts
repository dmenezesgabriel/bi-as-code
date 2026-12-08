import fc from "fast-check";
import { expect } from "vitest";

/**
 * The two invariants every `cn`-merged surface helper must keep: a site's
 * non-conflicting utilities survive the merge exactly once, and a site
 * override replaces the surface's utility instead of emitting both. Stated
 * over generated utilities so a new site is covered without touching the
 * test — see `field-surface.ts` and `popup-surface.ts` for the callers.
 *
 * @example
 * assertKeepsSiteUtilities(popupSurface, LAYOUT_EXTRAS);
 * assertOverridesSurfaceUtility(popupSurface, OVERRIDES);
 */
export function assertKeepsSiteUtilities(
  surface: (className?: string) => string,
  layoutExtras: readonly string[],
): void {
  fc.assert(
    fc.property(fc.subarray([...layoutExtras]), (extras) => {
      const merged = classesOf(surface(extras.join(" ")));

      expect(new Set(merged).size).toBe(merged.length);
      for (const extra of extras) expect(merged).toContain(extra);
    }),
  );
}

/** {@link assertKeepsSiteUtilities}'s override half: each pair is the site's
 * utility and the surface utility it must replace. */
export function assertOverridesSurfaceUtility(
  surface: (className?: string) => string,
  overrides: readonly (readonly [extra: string, replaced: string])[],
): void {
  fc.assert(
    fc.property(fc.constantFrom(...overrides), ([extra, replaced]) => {
      const merged = classesOf(surface(extra));

      expect(merged).toContain(extra);
      expect(merged).not.toContain(replaced);
      expect(new Set(merged).size).toBe(merged.length);
    }),
  );
}

/** A class attribute split into its utilities — the unit tests judge a
 * surface by the tokens it emits, not by the string's order. */
export function classesOf(value: string): string[] {
  return value.split(/\s+/).filter(Boolean);
}
