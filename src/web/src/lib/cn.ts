import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's default theme steps; `measure` is
// `--container-measure` in `styles.css`, `elevation-1..3` are its
// `--shadow-elevation-*` tokens, and the Fibonacci spacing and type steps are
// its `--spacing-*` and `--text-*` tokens. Without these declarations a
// caller's `max-w-none`/`shadow-sm`/`mt-4`/`text-lg` would sit beside them
// instead of replacing them, and `text-foreground` would read `text-display`
// as a colour and drop it.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      container: ["measure"],
      shadow: ["elevation-1", "elevation-2", "elevation-3"],
      spacing: [
        "group-gap",
        "block-gap",
        "subsection-gap",
        "section-gap",
        "major-section-gap",
      ],
      text: ["caption", "body", "subheading", "heading", "display"],
    },
  },
});

/**
 * Merge conditional class names and de-duplicate conflicting Tailwind
 * utilities. The only sanctioned import site for clsx/tailwind-merge —
 * dependency-cruiser enforces it so custom type-scale names can be taught
 * to the merge in exactly one place.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
