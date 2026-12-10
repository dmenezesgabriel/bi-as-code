import { describe, expect, it } from "vitest";
import { ColumnError } from "../value/types";
import type { Row } from "../../data/types";
import { toCategoryShares } from "./to-category-shares";

const SPEC = { category: "channel", value: "orders" } as const;

const ROWS: readonly Row[] = [
  { channel: "Direct", orders: 163 },
  { channel: "Marketplace", orders: 113 },
  { channel: "Partner", orders: 79 },
];

describe("toCategoryShares", () => {
  it("keeps the query's row order and every raw category cell", () => {
    // Arrange
    const rows: readonly Row[] = [
      { channel: 2026, orders: 2 },
      { channel: new Date(Date.UTC(2026, 0, 1)), orders: 5 },
    ];

    // Act
    const model = toCategoryShares(rows, SPEC);

    // Assert
    expect(model.shares).toEqual([
      { name: "2026", category: 2026, value: 2 },
      {
        name: String(new Date(Date.UTC(2026, 0, 1))),
        category: new Date(Date.UTC(2026, 0, 1)),
        value: 5,
      },
    ]);
  });

  it("sums every share into the total", () => {
    const model = toCategoryShares(ROWS, SPEC);
    expect(model.total).toBe(355);
  });

  it("maps each legend name back to the raw category cell", () => {
    const model = toCategoryShares(ROWS, SPEC);
    expect([...model.categoryValues]).toEqual([
      ["Direct", "Direct"],
      ["Marketplace", "Marketplace"],
      ["Partner", "Partner"],
    ]);
  });

  it("coerces a numeric string measure", () => {
    const model = toCategoryShares([{ channel: "Direct", orders: "12" }], SPEC);
    expect(model.shares).toEqual([
      { name: "Direct", category: "Direct", value: 12 },
    ]);
  });

  it("drops a row with a null or undefined category", () => {
    const model = toCategoryShares(
      [
        { channel: null, orders: 1 },
        { orders: 2 },
        { channel: "Direct", orders: 3 },
      ],
      SPEC,
    );
    expect(model.shares.map((share) => share.name)).toEqual(["Direct"]);
  });

  it("drops a row whose measure is null, non-numeric or infinite", () => {
    const model = toCategoryShares(
      [
        { channel: "Null", orders: null },
        { channel: "Text", orders: "many" },
        { channel: "Flag", orders: true },
        { channel: "Infinite", orders: Infinity },
        { channel: "Nan", orders: Number.NaN },
        { channel: "Kept", orders: 0 },
      ],
      SPEC,
    );
    expect(model.shares.map((share) => share.name)).toEqual(["Kept"]);
  });

  it("drops a negative measure — a share of a whole cannot be negative", () => {
    const model = toCategoryShares(
      [
        { channel: "Refund", orders: -5 },
        { channel: "Direct", orders: 5 },
      ],
      SPEC,
    );
    expect(model.shares).toEqual([
      { name: "Direct", category: "Direct", value: 5 },
    ]);
    expect(model.total).toBe(5);
  });

  it("passes duplicate categories through in row order, last cell winning the legend map", () => {
    // The fence's `group by` owns aggregation; the model never merges what
    // the query returned.
    const model = toCategoryShares(
      [
        { channel: "Direct", orders: 1 },
        { channel: "Direct", orders: 2 },
      ],
      SPEC,
    );
    expect(model.shares.map((share) => share.value)).toEqual([1, 2]);
    expect(model.total).toBe(3);
    expect([...model.categoryValues]).toEqual([["Direct", "Direct"]]);
  });

  it("returns an empty model for no rows", () => {
    expect(toCategoryShares([], SPEC)).toEqual({
      shares: [],
      total: 0,
      categoryValues: new Map(),
    });
  });

  it("returns an empty model when every row is dropped", () => {
    const model = toCategoryShares(
      [
        { channel: "Refund", orders: -1 },
        { channel: null, orders: 4 },
      ],
      SPEC,
    );
    expect(model).toEqual({ shares: [], total: 0, categoryValues: new Map() });
  });

  it("names a missing category column and lists the available ones", () => {
    // Arrange
    const project = (): unknown =>
      toCategoryShares([{ channel: "Direct", orders: 1 }], {
        category: "region",
        value: "orders",
      });

    // Assert
    expect(project).toThrow(ColumnError);
    expect(project).toThrow(/column "region".*available: channel, orders/);
  });

  it("names a missing measure column", () => {
    expect(() =>
      toCategoryShares([{ channel: "Direct", orders: 1 }], {
        category: "channel",
        value: "revenue",
      }),
    ).toThrow(/column "revenue"/);
  });
});
