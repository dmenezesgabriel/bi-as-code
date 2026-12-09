import { cn } from "../lib/cn";

/**
 * The bordered control box every filter input wears — radius, border, field
 * background and text — decided here once. A site adds only what is its own:
 * width, padding, height, hover and disabled faces.
 *
 * The focus ring is not part of it: `styles.css` draws one ring for every
 * focusable element, and a wrapper whose inner input draws none opts into
 * `.focus-ring-within` itself.
 *
 * @example
 * <Combobox.Trigger className={fieldBox(`${FIELD_CONTROL_HEIGHT} w-full px-2`)} />
 */
const FIELD_BOX =
  "rounded-md border border-input bg-field text-sm text-foreground";

/** {@link FIELD_BOX} merged with a site's own utilities, through `cn` so a
 * site overrides a box utility rather than emitting both. */
export function fieldBox(className?: string): string {
  return cn(FIELD_BOX, className);
}

/**
 * The type of every input's label. The slider sets it in a flex row that
 * also carries the live value; that row keeps `mb-1`, so it is as tall as
 * {@link FIELD_LABEL_ROW} and its label sits on the same line.
 */
export const FIELD_LABEL_TEXT =
  "cursor-default truncate text-sm font-medium text-label";

/**
 * The two lines a reader scans a `<FilterBar>` row by: every input's label
 * on one, every control box on the other. The bar aligns its children to the
 * top (`items-start`), so one single-row label (`truncate` keeps a long title
 * from wrapping onto a second row) above one 36 px box puts both lines level
 * across a row, whatever a neighbour grows to below its box. A box with no
 * label row (the toggle) drops by the row's height to meet the control line.
 *
 * Tailwind reads class names literally, so the height lives here as both its
 * fixed and its minimum form: a multi-select grows past it as chips wrap.
 */
export const FIELD_LABEL_ROW = `mb-1 block ${FIELD_LABEL_TEXT}`;

/**
 * Drops a box with no label row by {@link FIELD_LABEL_ROW}'s height — its
 * 20 px `text-sm` line plus the 4 px `mb-1` gap — onto the control line.
 */
export const FIELD_LABEL_ROW_OFFSET = "mt-6";

/** The height of every bordered control box on the bar. */
export const FIELD_CONTROL_HEIGHT = "h-9";

/** {@link FIELD_CONTROL_HEIGHT} for a box that grows with its content. */
export const FIELD_CONTROL_MIN_HEIGHT = "min-h-9";
