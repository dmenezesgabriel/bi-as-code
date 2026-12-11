import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { ColumnError } from "../value/types";
import { toRadial } from "./to-radial";

const SPEC = { category: "stage", value: "orders" } as const;
const SPLIT = { ...SPEC, series: "channel" } as const;

const ROWS: readonly Row[] = [
  { stage: "Cart", channel: "Direct", orders: 10 },
  { stage: "Checkout", channel: "Direct", orders: 20 },
  { stage: "Cart", channel: "Email", orders: 5 },
];

describe("toRadial", () => {
  it("keeps categories in first-appearance order with their raw cells", () => {
    const day = new Date("2026-01-05T00:00:00Z");
    const model = toRadial(
      [
        { day, orders: 3 },
        { day: new Date("2026-01-06T00:00:00Z"), orders: 4 },
      ],
      { category: "day", value: "orders" },
    );
    expect(model.categories).toEqual([day, new Date("2026-01-06T00:00:00Z")]);
  });

  it("emits one value per category for every series, aligned by index", () => {
    const model = toRadial(ROWS, SPLIT);
    expect(model.categories).toEqual(["Cart", "Checkout"]);
    expect(model.series).toEqual([
      { name: "Direct", values: [10, 20] },
      { name: "Email", values: [5, 0] },
    ]);
  });

  it("lets the last row win a repeated (category, series) cell", () => {
    const model = toRadial(
      [...ROWS, { stage: "Cart", channel: "Direct", orders: 30 }],
      SPLIT,
    );
    expect(model.series).toEqual([
      { name: "Direct", values: [30, 20] },
      { name: "Email", values: [5, 0] },
    ]);
  });

  it("reads a missing cell as 0 so every polygon has a vertex", () => {
    const model = toRadial(ROWS, SPLIT);
    expect(model.series[1]?.values).toEqual([5, 0]);
  });

  it("reads a non-numeric measure as 0 instead of dropping the row", () => {
    const model = toRadial(
      [
        { stage: "Cart", channel: "Paid", orders: "n/a" },
        { stage: "Checkout", channel: "Paid", orders: null },
      ],
      SPLIT,
    );
    expect(model.series).toEqual([{ name: "Paid", values: [0, 0] }]);
  });

  it("clamps a negative measure to 0, since a radius cannot be negative", () => {
    const model = toRadial(
      [
        { stage: "Cart", channel: "Paid", orders: -7 },
        { stage: "Checkout", channel: "Paid", orders: 4 },
      ],
      SPLIT,
    );
    expect(model.series).toEqual([{ name: "Paid", values: [0, 4] }]);
  });

  it("groups a null series cell under Unknown", () => {
    const model = toRadial(
      [
        { stage: "Cart", channel: null, orders: 7 },
        { stage: "Checkout", channel: "Email", orders: 3 },
      ],
      SPLIT,
    );
    expect(model.series).toEqual([
      { name: "Unknown", values: [7, 0] },
      { name: "Email", values: [0, 3] },
    ]);
  });

  it("names the single series after the value column when series is unbound", () => {
    // With no series column the cell is the category alone, so the two Cart
    // rows are one cell and the fence's last row wins — never a sum.
    const model = toRadial(ROWS, SPEC);
    expect(model.series).toEqual([{ name: "orders", values: [5, 20] }]);
  });

  it("drops a row whose category is null or undefined", () => {
    const model = toRadial(
      [
        { stage: null, channel: "Orphan", orders: 9 },
        { stage: undefined, channel: "Orphan", orders: 8 },
        { stage: "Cart", channel: "Direct", orders: 1 },
      ],
      SPLIT,
    );
    expect(model.categories).toEqual(["Cart"]);
    expect(model.series).toEqual([{ name: "Direct", values: [1] }]);
  });

  it("treats a numeric category and its string form as one axis", () => {
    const model = toRadial(
      [
        { stage: 1, orders: 5 },
        { stage: "1", orders: 9 },
        { stage: 2, orders: 3 },
      ],
      SPEC,
    );
    expect(model.categories).toEqual([1, 2]);
    expect(model.series).toEqual([{ name: "orders", values: [9, 3] }]);
  });

  it("returns an empty model for no rows", () => {
    expect(toRadial([], SPEC)).toEqual({ categories: [], series: [] });
  });

  it.each(["category", "value"] as const)(
    "throws ColumnError when %s names a column the result lacks",
    (prop) => {
      const spec = { ...SPEC, [prop]: "nope" };
      expect(() => toRadial(ROWS, spec)).toThrowError(ColumnError);
      expect(() => toRadial(ROWS, spec)).toThrowError(/"nope".*stage.*orders/);
    },
  );

  it("throws ColumnError when series names a column the result lacks", () => {
    const spec = { ...SPLIT, series: "channelx" };
    expect(() => toRadial(ROWS, spec)).toThrowError(ColumnError);
    expect(() => toRadial(ROWS, spec)).toThrowError(
      /"channelx".*stage.*channel.*orders/,
    );
  });

  it("still reports a column miss when no row is usable", () => {
    expect(() =>
      toRadial([{ stage: null, channel: "Direct", orders: null }], {
        ...SPLIT,
        value: "nope",
      }),
    ).toThrowError(ColumnError);
  });
});
