import { cn } from "../lib/cn";

/**
 * The two faces of the card box: the raised `card` the widget cards and a
 * `variant="card"` accordion wear, and the inset `well` a shaded accordion
 * or tab tray wears — the same border and radius, a different background,
 * and only the card lifts off the page.
 */
export type CardSurfaceVariant = "card" | "well";

const CARD_BOX = "rounded-lg border border-card-border";

const CARD_FACE: Record<CardSurfaceVariant, string> = {
  card: "bg-card shadow-elevation-1",
  well: "bg-accent",
};

/**
 * The bordered surface every card and well wears — radius, border, background
 * and elevation — decided here once. A site adds only what is its own
 * (padding, its text colour) and may override one surface utility: the tab
 * indicator draws the card face at the inner radius of the tray it slides in.
 *
 * @example
 * <div data-widget-card className={cardSurface("card", "p-4")} />
 */
export function cardSurface(
  variant: CardSurfaceVariant,
  className?: string,
): string {
  return cn(CARD_BOX, CARD_FACE[variant], className);
}
