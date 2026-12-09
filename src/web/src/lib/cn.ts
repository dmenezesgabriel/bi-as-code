import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's default theme steps; `measure` is
// `--container-measure` in `styles.css` and `elevation-1..3` are its
// `--shadow-elevation-*` tokens, so without these declarations a caller's
// `max-w-none`/`shadow-sm` would sit beside them instead of replacing them.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      container: ["measure"],
      shadow: ["elevation-1", "elevation-2", "elevation-3"],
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
