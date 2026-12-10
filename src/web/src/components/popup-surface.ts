import { cn } from "../lib/cn";

/**
 * The bordered, elevated box every portalized popup wears — the option list
 * a select opens, the date range's presets and fields, the language menu —
 * decided here once. A site adds only what is its own: its width (often the
 * anchor's), the clipping its rounded corners need, a menu's vertical
 * padding, or `outline-none` where the popup itself is focused.
 *
 * It opens and closes from its own anchor corner: `--transform-origin` is
 * the point Base UI computed against the trigger, and the opacity/scale
 * transition runs on the page's one rhythm, so `prefers-reduced-motion`
 * stops it without a rule here. Base UI keeps the element mounted until the
 * transition ends, and returns focus to the trigger on close.
 *
 * The element that positions it against its anchor, and the dividers inside
 * it, are not part of the surface.
 *
 * @example
 * <Popover.Popup className={popupSurface("w-56 overflow-hidden")}>
 */
const POPUP_BOX =
  "rounded-md border border-input bg-popover text-sm text-foreground shadow-elevation-3 origin-(--transform-origin) transition-[opacity,scale] duration-(--motion-duration) ease-(--motion-ease) data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0";

/** {@link POPUP_BOX} merged with a site's own utilities, through `cn` so a
 * site overrides a surface utility rather than emitting both. */
export function popupSurface(className?: string): string {
  return cn(POPUP_BOX, className);
}
