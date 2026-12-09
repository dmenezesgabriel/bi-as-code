import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  EMPTY_COLUMN_LAYOUT,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  moveColumn,
  parseColumnLayout,
  reconcileColumnLayout,
  seedColumnWidths,
  serializeColumnLayout,
  setColumnWidth,
  toggleColumnHidden,
  visibleColumnIds,
} from "./column-layout";
import type { ColumnLayout } from "./types";

/**
 * The layout's invariants, not one example: reconciliation always yields a
 * permutation of the result's ids, is idempotent, and keeps a hidden id out
 * of the visible order; a toggle is its own inverse; a move preserves the
 * multiset; a width is always inside the clamp; and the codec round-trips
 * every layout and never throws on arbitrary text.
 */

const IDS = fc.uniqueArray(fc.stringMatching(/^[a-z][a-z_]{0,7}$/), {
  minLength: 1,
  maxLength: 6,
});

const LAYOUT: fc.Arbitrary<ColumnLayout> = fc.record({
  order: fc.array(fc.string()),
  hidden: fc.array(fc.string()),
  widths: fc.dictionary(
    fc.string(),
    fc.double({ noNaN: true, noDefaultInfinity: true }),
  ),
});

function sorted(ids: readonly string[]): string[] {
  return [...ids].sort();
}

describe("column layout invariants", () => {
  it("reconciliation is a permutation of the result's ids, deduplicated", () => {
    fc.assert(
      fc.property(IDS, LAYOUT, (ids, layout) => {
        const { order } = reconcileColumnLayout(layout, ids);

        expect(sorted(order)).toEqual(sorted(ids));
        expect(new Set(order).size).toBe(order.length);
      }),
    );
  });

  it("reconciliation is idempotent", () => {
    fc.assert(
      fc.property(IDS, LAYOUT, (ids, layout) => {
        const once = reconcileColumnLayout(layout, ids);

        expect(reconcileColumnLayout(once, ids)).toEqual(once);
      }),
    );
  });

  it("partitions the reconciled order into visible and hidden", () => {
    fc.assert(
      fc.property(IDS, LAYOUT, (ids, layout) => {
        const reconciled = reconcileColumnLayout(layout, ids);
        const visible = visibleColumnIds(reconciled);
        const hidden = reconciled.hidden;

        expect(sorted([...visible, ...hidden])).toEqual(
          sorted(reconciled.order),
        );
        expect(visible.filter((id) => hidden.includes(id))).toEqual([]);
      }),
    );
  });

  it("toggling a known id twice restores the layout", () => {
    fc.assert(
      fc.property(IDS, LAYOUT, (ids, layout) => {
        const reconciled = reconcileColumnLayout(layout, ids);
        const id = reconciled.order[0]!;

        expect(
          toggleColumnHidden(toggleColumnHidden(reconciled, id), id),
        ).toEqual(reconciled);
      }),
    );
  });

  it("moving a known id preserves the order's multiset", () => {
    fc.assert(
      fc.property(IDS, LAYOUT, fc.nat(), (ids, layout, index) => {
        const reconciled = reconcileColumnLayout(layout, ids);
        const [id] = reconciled.order;
        const toIndex = Math.min(index, reconciled.order.length - 1);
        const expected = [...reconciled.order];
        const [moved] = expected.splice(0, 1);
        expected.splice(toIndex, 0, moved!);

        expect(moveColumn(reconciled, id!, index)).toEqual({
          ...reconciled,
          order: expected,
        });
      }),
    );
  });

  it("a stored width always lands inside the clamp", () => {
    fc.assert(
      fc.property(
        IDS,
        LAYOUT,
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        (ids, layout, width) => {
          const reconciled = reconcileColumnLayout(layout, ids);
          const id = reconciled.order[0]!;
          const sized = setColumnWidth(reconciled, id, width);

          expect(sized.widths[id]).toBeGreaterThanOrEqual(MIN_COLUMN_WIDTH);
          expect(sized.widths[id]).toBeLessThanOrEqual(MAX_COLUMN_WIDTH);
        },
      ),
    );
  });

  it("seeded widths only name columns the layout holds, inside the clamp", () => {
    fc.assert(
      fc.property(
        IDS,
        LAYOUT,
        fc.dictionary(
          fc.string(),
          fc.double({ noNaN: true, noDefaultInfinity: true }),
        ),
        (ids, layout, measured) => {
          const reconciled = reconcileColumnLayout(layout, ids);
          const seeded = seedColumnWidths(reconciled, measured);

          for (const [id, width] of Object.entries(seeded.widths)) {
            expect(reconciled.order).toContain(id);
            expect(width).toBeGreaterThanOrEqual(MIN_COLUMN_WIDTH);
            expect(width).toBeLessThanOrEqual(MAX_COLUMN_WIDTH);
          }
        },
      ),
    );
  });

  it("the text codec round-trips a reconciled layout", () => {
    fc.assert(
      fc.property(IDS, LAYOUT, (ids, layout) => {
        const reconciled = reconcileColumnLayout(layout, ids);

        expect(parseColumnLayout(serializeColumnLayout(reconciled))).toEqual(
          reconciled,
        );
      }),
    );
  });

  it("parsing arbitrary text never throws and never invents keys", () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const parsed = parseColumnLayout(raw);

        expect(Object.keys(parsed).sort()).toEqual([
          "hidden",
          "order",
          "widths",
        ]);
        expect(Array.isArray(parsed.order)).toBe(true);
      }),
    );
    expect(parseColumnLayout(null)).toEqual(EMPTY_COLUMN_LAYOUT);
  });
});
