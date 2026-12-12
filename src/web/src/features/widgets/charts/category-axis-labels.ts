/**
 * The shape a crowded category axis draws its names in. A phone-width chart
 * with six long stage names cannot paint them flat: the engine's thinning
 * drops all but two, so a bar a reader cannot name. These rules pick the
 * least intrusive shape whose labels still fit their slot — flat, then
 * wrapped onto two lines, then turned 45 degrees, then read bottom-up —
 * measured against the slot the axis actually has.
 */

/** Air a label wants between itself and its neighbour. */
export const CATEGORY_LABEL_GAP_PX = 8;
/** The font a turned axis draws at; a size down, so a turn stays compact. */
export const CATEGORY_LABEL_FONT_SIZE = 10;
/** One line's height at `CATEGORY_LABEL_FONT_SIZE`. */
export const CATEGORY_LABEL_LINE_HEIGHT_PX = 12;

const COS_45 = Math.SQRT1_2;
const SIN_45 = Math.SQRT1_2;

export interface CategoryLabelPlan {
  /** Degrees the axis turns its labels; 0 keeps them flat. */
  readonly rotate: 0 | 45 | 90;
  /** Whether a name is broken onto two lines at its space. */
  readonly wrap: boolean;
  /** The font a turned axis draws at; `undefined` keeps the axis' own. */
  readonly fontSize: number | undefined;
  /**
   * The widest label the plan promises inside its slot, in px — `0` when the
   * plan promises nothing and leaves the axis to the engine's thinning.
   */
  readonly widestLabelPx: number;
}

export interface CategoryLabelShape {
  /** The slot one category occupies, in px. */
  readonly slotPx: number;
  /** The font the label widths were measured in. */
  readonly baseFontSizePx: number;
  /** Each name's width, unwrapped, at `baseFontSizePx`. */
  readonly widthsPx: readonly number[];
  /** Each name's widest line after `wrapAxisName`, at `baseFontSizePx`. */
  readonly wrappedWidthsPx: readonly number[];
}

/**
 * The least intrusive shape whose labels fit the slot, or a plan that
 * promises nothing and lets the engine thin the axis. A turned label's
 * horizontal extent is `width·cos(angle) + height·sin(angle)`, so an angle
 * only earns its turn when the names fit at that angle: 45 degrees keeps
 * most of a name, 90 degrees keeps all of it at the cost of a tall axis.
 *
 * @example
 * planCategoryLabels({ slotPx: 36, baseFontSizePx: 12,
 *   widthsPx: [69, 69], wrappedWidthsPx: [52, 52] });
 * // { rotate: 90, wrap: false, fontSize: 10, widestLabelPx: 12 }
 */
export function planCategoryLabels(
  shape: CategoryLabelShape,
): CategoryLabelPlan {
  const available = shape.slotPx - CATEGORY_LABEL_GAP_PX;
  const nothing: CategoryLabelPlan = {
    rotate: 0,
    wrap: false,
    fontSize: undefined,
    widestLabelPx: 0,
  };
  if (!Number.isFinite(available) || available <= 0) return nothing;
  if (shape.widthsPx.length === 0) return nothing;
  const widest = Math.max(...shape.widthsPx);
  if (widest <= available) {
    return {
      rotate: 0,
      wrap: false,
      fontSize: undefined,
      widestLabelPx: widest,
    };
  }
  const widestWrapped = Math.max(...shape.wrappedWidthsPx);
  if (widestWrapped <= available) {
    return {
      rotate: 0,
      wrap: true,
      fontSize: undefined,
      widestLabelPx: widestWrapped,
    };
  }
  const scale = CATEGORY_LABEL_FONT_SIZE / shape.baseFontSizePx;
  const turned = widest * scale;
  const line = CATEGORY_LABEL_LINE_HEIGHT_PX;
  const across45 = (available - line * SIN_45) / COS_45;
  if (turned <= across45) {
    return {
      rotate: 45,
      wrap: false,
      fontSize: CATEGORY_LABEL_FONT_SIZE,
      widestLabelPx: turned * COS_45 + line * SIN_45,
    };
  }
  if (line <= available) {
    return {
      rotate: 90,
      wrap: false,
      fontSize: CATEGORY_LABEL_FONT_SIZE,
      widestLabelPx: line,
    };
  }
  return nothing;
}
