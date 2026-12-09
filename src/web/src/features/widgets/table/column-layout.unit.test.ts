import { describe, expect, it } from "vitest";
import {
  EMPTY_COLUMN_LAYOUT,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  clearColumnWidth,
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

const IDS = ["region", "orders", "revenue"];

const layout = (overrides: Partial<ColumnLayout> = {}): ColumnLayout => ({
  ...EMPTY_COLUMN_LAYOUT,
  order: IDS,
  ...overrides,
});

describe("reconcileColumnLayout", () => {
  it("keeps the stored order and appends a column the result gained", () => {
    const reconciled = reconcileColumnLayout(
      layout({ order: ["revenue", "region"] }),
      IDS,
    );

    expect(reconciled.order).toEqual(["revenue", "region", "orders"]);
  });

  it("drops an id the result no longer has, from order, hidden and widths", () => {
    const stale = layout({
      hidden: ["orders", "gone"],
      widths: { orders: 120, gone: 200 },
    });

    const reconciled = reconcileColumnLayout(stale, ["region", "revenue"]);

    expect(reconciled).toEqual({
      order: ["region", "revenue"],
      hidden: [],
      widths: {},
    });
  });

  it("deduplicates a hand-edited order and keeps hidden ids in it", () => {
    const reconciled = reconcileColumnLayout(
      layout({ order: ["region", "region", "orders"], hidden: ["orders"] }),
      IDS,
    );

    expect(reconciled.order).toEqual(["region", "orders", "revenue"]);
  });
});

describe("visibleColumnIds", () => {
  it("lists the order minus the hidden ids", () => {
    expect(visibleColumnIds(layout({ hidden: ["orders"] }))).toEqual([
      "region",
      "revenue",
    ]);
  });

  it("is empty when every column is hidden", () => {
    expect(visibleColumnIds(layout({ hidden: IDS }))).toEqual([]);
  });
});

describe("toggleColumnHidden", () => {
  it("hides a visible id and shows it again", () => {
    const hidden = toggleColumnHidden(layout(), "orders");

    expect(hidden.hidden).toEqual(["orders"]);
    expect(toggleColumnHidden(hidden, "orders").hidden).toEqual([]);
  });

  it("ignores an id the layout does not hold", () => {
    expect(toggleColumnHidden(layout(), "gone")).toEqual(layout());
  });
});

describe("moveColumn", () => {
  it("moves an id to the target index", () => {
    expect(moveColumn(layout(), "revenue", 0).order).toEqual([
      "revenue",
      "region",
      "orders",
    ]);
  });

  it("clamps the target index to the order's ends", () => {
    expect(moveColumn(layout(), "region", 99).order).toEqual([
      "orders",
      "revenue",
      "region",
    ]);
    expect(moveColumn(layout(), "revenue", -4).order).toEqual([
      "revenue",
      "region",
      "orders",
    ]);
  });

  it("ignores an id the layout does not hold", () => {
    expect(moveColumn(layout(), "gone", 0)).toEqual(layout());
  });
});

describe("column widths", () => {
  it("stores a rounded width inside the clamp", () => {
    expect(setColumnWidth(layout(), "orders", 120.6).widths).toEqual({
      orders: 121,
    });
    expect(setColumnWidth(layout(), "orders", 5).widths).toEqual({
      orders: MIN_COLUMN_WIDTH,
    });
    expect(setColumnWidth(layout(), "orders", 5000).widths).toEqual({
      orders: MAX_COLUMN_WIDTH,
    });
  });

  it("ignores a non-finite width and an unknown id", () => {
    expect(setColumnWidth(layout(), "orders", Number.NaN)).toEqual(layout());
    expect(setColumnWidth(layout(), "orders", Infinity)).toEqual(layout());
    expect(setColumnWidth(layout(), "gone", 120)).toEqual(layout());
  });

  it("clears one width and keeps the others", () => {
    const sized = layout({ widths: { orders: 120, region: 90 } });

    expect(clearColumnWidth(sized, "orders").widths).toEqual({ region: 90 });
  });

  it("seeds every measured column, clamped, in one layout", () => {
    const seeded = seedColumnWidths(layout(), {
      region: 90.4,
      orders: 5,
      gone: 300,
    });

    expect(seeded.widths).toEqual({
      region: 90,
      orders: MIN_COLUMN_WIDTH,
    });
  });
});

describe("parseColumnLayout", () => {
  it("returns the default for null, empty and corrupt text", () => {
    for (const raw of [null, "", "not json", "[]", '"text"', "null"]) {
      expect(parseColumnLayout(raw)).toEqual(EMPTY_COLUMN_LAYOUT);
    }
  });

  it("keeps the three known keys and ignores the rest", () => {
    const parsed = parseColumnLayout(
      JSON.stringify({
        order: ["revenue"],
        hidden: ["region"],
        widths: { revenue: 140 },
        pinned: ["region"],
      }),
    );

    expect(parsed).toEqual({
      order: ["revenue"],
      hidden: ["region"],
      widths: { revenue: 140 },
    });
  });

  it("drops wrong-typed entries instead of throwing", () => {
    const parsed = parseColumnLayout(
      JSON.stringify({
        order: ["revenue", 3, null],
        hidden: "region",
        widths: { revenue: "wide", orders: 100 },
      }),
    );

    expect(parsed).toEqual({
      order: ["revenue"],
      hidden: [],
      widths: { orders: 100 },
    });
  });
});

describe("serializeColumnLayout", () => {
  it("round-trips a reconciled layout, width keys in id order", () => {
    const reconciled = reconcileColumnLayout(
      layout({ hidden: ["region"], widths: { revenue: 140, orders: 90 } }),
      IDS,
    );

    const text = serializeColumnLayout(reconciled);

    expect(parseColumnLayout(text)).toEqual(reconciled);
    expect(text).toBe(
      '{"hidden":["region"],"order":["region","orders","revenue"],"widths":{"orders":90,"revenue":140}}',
    );
  });
});
