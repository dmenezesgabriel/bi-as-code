import { cn } from "../lib/cn";

/**
 * The bordered, elevated box every portalized popup wears — the option list
 * a select opens, the date range's presets and fields, the language menu —
 * decided here once. A site adds only what is its own: its width (often the
 * anchor's), the clipping its rounded corners need, a menu's vertical
 * padding, or `outline-none` where the popup itself is focused.
 *
 * The element that positions it against its anchor, and the dividers inside
 * it, are not part of the surface.
 *
 * @example
 * <Popover.Popup className={popupSurface("w-56 overflow-hidden")}>
 */
const POPUP_BOX =
  "rounded-md border border-input bg-popover text-sm text-foreground shadow-elevation-3";

/** {@link POPUP_BOX} merged with a site's own utilities, through `cn` so a
 * site overrides a surface utility rather than emitting both. */
export function popupSurface(className?: string): string {
  return cn(POPUP_BOX, className);
}
