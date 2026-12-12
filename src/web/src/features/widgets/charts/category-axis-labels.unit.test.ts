import { describe, expect, it } from "vitest";
import {
  CATEGORY_LABEL_FONT_SIZE,
  CATEGORY_LABEL_GAP_PX,
  CATEGORY_LABEL_LINE_HEIGHT_PX,
  planCategoryLabels,
} from "./category-axis-labels";

/** Six equal names, as the width a plan decides on. */
function six(width: number): number[] {
  return [width, width, width, width, width, width];
}

/** A plan over six names measured at the axis' own 12 px font. */
function plan(args: {
  slotPx: number;
  width: number;
  wrapped: number;
}): ReturnType<typeof planCategoryLabels> {
  return planCategoryLabels({
    slotPx: args.slotPx,
    baseFontSizePx: 12,
    widthsPx: six(args.width),
    wrappedWidthsPx: six(args.wrapped),
  });
}

describe("planCategoryLabels", () => {
  it("leaves a flat axis alone when every name fits its slot", () => {
    expect(plan({ slotPx: 120, width: 60, wrapped: 60 })).toEqual({
      rotate: 0,
      wrap: false,
      fontSize: undefined,
      widestLabelPx: 60,
    });
  });

  it("wraps names onto two lines before it rotates them", () => {
    const chosen = plan({ slotPx: 62, width: 80, wrapped: 36 });

    expect(chosen).toMatchObject({ rotate: 0, wrap: true });
  });

  it("rotates 45 degrees when only the diagonal fits the names", () => {
    const chosen = plan({ slotPx: 75, width: 80, wrapped: 70 });

    expect(chosen).toMatchObject({
      rotate: 45,
      wrap: false,
      fontSize: CATEGORY_LABEL_FONT_SIZE,
    });
    expect(chosen.widestLabelPx).toBeLessThanOrEqual(
      75 - CATEGORY_LABEL_GAP_PX,
    );
  });

  it("reads names bottom-up when no shallower angle fits them", () => {
    const chosen = plan({ slotPx: 36, width: 69, wrapped: 52 });

    expect(chosen).toMatchObject({
      rotate: 90,
      wrap: false,
      fontSize: CATEGORY_LABEL_FONT_SIZE,
    });
    expect(chosen.widestLabelPx).toBe(CATEGORY_LABEL_LINE_HEIGHT_PX);
  });

  it("never plans a label wider than its slot", () => {
    for (const slotPx of [24, 36, 62, 120, 480]) {
      const chosen = plan({ slotPx, width: 69, wrapped: 52 });

      expect(chosen.widestLabelPx).toBeLessThanOrEqual(
        slotPx - CATEGORY_LABEL_GAP_PX,
      );
    }
  });

  it("leaves a slot too narrow for one line to the engine's thinning", () => {
    expect(plan({ slotPx: 16, width: 69, wrapped: 52 })).toEqual({
      rotate: 0,
      wrap: false,
      fontSize: undefined,
      widestLabelPx: 0,
    });
  });

  it("plans nothing for a host with no box", () => {
    expect(plan({ slotPx: 0, width: 69, wrapped: 52 }).widestLabelPx).toBe(0);
  });
});
