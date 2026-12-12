import { BAR_MAX_WIDTH_PX } from "./to-option";
import type { WaterfallStep } from "./types";

/**
 * Sizing and placement contract for a waterfall's `renderItem`.
 *
 * A `custom` series draws its own rectangles, so echarts never lays out a
 * bar or a label for it: these rules decide the bar's width, how a label is
 * measured and where it sits, and how far the value axis has to reach so no
 * label below a bar touches the axis line. Every rule is a pure number, so
 * the geometry stays testable without a canvas.
 */

/**
 * A bar takes this share of its category slot, so the connector between two
 * bars always has visible length. The cap is the chart family's own
 * `barMaxWidth` (`BAR_MAX_WIDTH_PX`): a three-bar bridge on a wide page must
 * not turn into slabs.
 */
export const BAR_WIDTH_RATIO = 0.68;

/** A zero change still draws a hairline at its running-total level. */
export const MIN_BAR_HEIGHT_PX = 1;

/**
 * Connector hairline. Sub-pixel so it reads as a guide, not a bar edge, on
 * both 1x (anti-aliased, faint) and 2x (crisp 1–2 device px) displays.
 */
export const CONNECTOR_WIDTH_PX = 0.75;
export const CONNECTOR_ALPHA = 0.5;

export const LABEL_FONT_SIZE = 11;
/** Vertical gap between a bar's free end and its value label. */
export const LABEL_GAP_PX = 4;
/** Air on either side of a label before it counts as colliding with its neighbour. */
export const LABEL_SIDE_PADDING_PX = 3;
/**
 * A label's painted width as a share of its font size per character. The
 * custom series has no text measurement (`renderItem`'s api measures data,
 * not glyphs), so the labels are estimated: the box is only used to decide
 * whether a slot is wide enough, where a few px either way never flips a
 * real page.
 */
const LABEL_CHAR_WIDTH_RATIO = 0.6;

/**
 * The bar width for one category slot — a fixed share, capped so a narrow
 * bridge on a wide page keeps its connectors readable.
 *
 * @example
 * resolveBarWidth(50) // 34
 * resolveBarWidth(400) // 60
 */
export function resolveBarWidth(slotWidthPx: number): number {
  if (!Number.isFinite(slotWidthPx) || slotWidthPx <= 0) return 0;
  return Math.min(slotWidthPx * BAR_WIDTH_RATIO, BAR_MAX_WIDTH_PX);
}

/**
 * The estimated painted width of a value label, in px. `0` for an empty
 * label or an unusable font size, so a label never reserves room it has no
 * text for.
 *
 * @example
 * measureLabelPx("+1,250", 10) // 36
 */
export function measureLabelPx(
  label: string,
  fontSize: number = LABEL_FONT_SIZE,
): number {
  if (!Number.isFinite(fontSize) || fontSize <= 0) return 0;
  return label.length * fontSize * LABEL_CHAR_WIDTH_RATIO;
}

/**
 * Whether one value label fits inside one category slot with air on both
 * sides. A label is decided on its own: at a width where the short changes
 * fit but a total's longer figure does not, the changes keep their numbers
 * and the total leans on its tooltip, rather than the whole row going.
 *
 * @example
 * labelFits(40, 46) // true
 */
export function labelFits(labelWidthPx: number, slotWidthPx: number): boolean {
  if (!Number.isFinite(slotWidthPx) || slotWidthPx <= 0) return false;
  if (!Number.isFinite(labelWidthPx)) return false;
  return labelWidthPx + 2 * LABEL_SIDE_PADDING_PX <= slotWidthPx;
}

/**
 * A label sits at the bar's free end: above when the bar ends higher than it
 * starts (increases, positive totals), below when it ends lower.
 *
 * @example
 * labelPlacement({ start: 40, end: 10 }) // "below"
 */
export function labelPlacement(
  step: Pick<WaterfallStep, "start" | "end">,
): "above" | "below" {
  return step.end >= step.start ? "above" : "below";
}

/** Pixels a below-bar label needs between the bar's low end and the axis line. */
export function belowLabelRoomPx(fontSize: number = LABEL_FONT_SIZE): number {
  return fontSize + LABEL_GAP_PX + 2;
}

/**
 * The value-axis floor (in data units) a waterfall needs so no label drawn
 * below a bar can reach the axis line — `undefined` when the natural floor
 * already leaves room, so the axis and the chart's gutter stay untouched for
 * every bridge without a fall. The fix stays inside the plot rather than
 * growing the gutter: side-by-side charts keep aligned baselines whether or
 * not their data happens to include a decrease.
 *
 * @example
 * requiredAxisFloor({ steps: [{ start: 40, end: 0 }], extentMin: 0,
 *   extentMax: 100, plotHeightPx: 200 }) // -8.5
 */
export function requiredAxisFloor(args: {
  readonly steps: readonly Pick<WaterfallStep, "start" | "end">[];
  readonly extentMin: number;
  readonly extentMax: number;
  readonly plotHeightPx: number;
  /** Room a label needs; defaults to the built-in label size. */
  readonly labelRoomPx?: number;
}): number | undefined {
  const { extentMin, extentMax, plotHeightPx } = args;
  const labelRoomPx = args.labelRoomPx ?? belowLabelRoomPx();
  const span = extentMax - extentMin;
  if (!Number.isFinite(span) || span <= 0) return undefined;
  if (!Number.isFinite(plotHeightPx) || plotHeightPx <= 0) return undefined;
  const belowEnds = args.steps
    .filter((step) => labelPlacement(step) === "below")
    .map((step) => step.end);
  if (belowEnds.length === 0) return undefined;
  const roomUnits = (labelRoomPx / plotHeightPx) * span;
  const floor = Math.min(...belowEnds) - roomUnits;
  return floor < extentMin ? floor : undefined;
}
