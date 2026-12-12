import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  CATEGORY_LABEL_GAP_PX,
  planCategoryLabels,
} from "./category-axis-labels";

/**
 * The category-label plan's invariants, not one example: a plan either
 * promises labels that fit their slot or promises nothing at all, and a
 * wider slot never asks for a steeper shape than a narrower one.
 */

const widthsArb = fc.array(fc.integer({ min: 8, max: 160 }), {
  minLength: 2,
  maxLength: 12,
});

describe("planCategoryLabels — invariants", () => {
  it("promises a fit or leaves the axis to the engine", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 600 }),
        widthsArb,
        widthsArb,
        (slotPx, widthsPx, wrappedWidthsPx) => {
          const chosen = planCategoryLabels({
            slotPx,
            baseFontSizePx: 12,
            widthsPx,
            wrappedWidthsPx,
          });

          if (chosen.widestLabelPx === 0) return;
          expect(chosen.widestLabelPx).toBeLessThanOrEqual(
            slotPx - CATEGORY_LABEL_GAP_PX,
          );
          expect(chosen.wrap && chosen.rotate !== 0).toBe(false);
        },
      ),
    );
  });

  it("keeps a shape that fits when the slot grows", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 40, max: 300 }),
        fc.integer({ min: 0, max: 260 }),
        widthsArb,
        widthsArb,
        (slotPx, extra, widthsPx, wrappedWidthsPx) => {
          const narrow = planCategoryLabels({
            slotPx,
            baseFontSizePx: 12,
            widthsPx,
            wrappedWidthsPx,
          });
          const wide = planCategoryLabels({
            slotPx: slotPx + extra,
            baseFontSizePx: 12,
            widthsPx,
            wrappedWidthsPx,
          });

          expect(steeper(wide)).toBeLessThanOrEqual(steeper(narrow));
        },
      ),
    );
  });
});

/** How far a plan turns the text: flat, wrapped, 45, bottom-up. */
function steeper(plan: ReturnType<typeof planCategoryLabels>): number {
  if (plan.rotate === 90) return 3;
  if (plan.rotate === 45) return 2;
  return plan.wrap ? 1 : 0;
}
