import { cn } from "../lib/cn";

/**
 * The two faces of a chrome button: `ghost`, the padding-only header toggle
 * whose glyph and surroundings set its box, and `icon`, the 24 px square the
 * table's pager rows are built from.
 */
export type ButtonSurfaceVariant = "ghost" | "icon";

const BUTTON_BOX =
  "rounded-sm text-muted-foreground transition-[scale,background-color,color,box-shadow] duration-(--motion-duration) ease-(--motion-ease) enabled:active:scale-[0.97] hover:bg-accent hover:text-accent-foreground hover:shadow-elevation-2";

const BUTTON_FACE: Record<ButtonSurfaceVariant, string> = {
  ghost: "p-1.5",
  icon: "inline-flex size-6 items-center justify-center disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:shadow-none",
};

/**
 * The chrome every header and pager button wears — radius, muted text and the
 * hover face — decided here once. A site adds only what is its own (its place
 * in the row, the face a popup trigger takes while open) and may override one
 * surface utility, because the merge through `cn` replaces rather than emits
 * both.
 *
 * @example
 * <Menu.Trigger className={buttonSurface("ghost", "ml-2")} />
 */
export function buttonSurface(
  variant: ButtonSurfaceVariant,
  className?: string,
): string {
  return cn(BUTTON_BOX, BUTTON_FACE[variant], className);
}
