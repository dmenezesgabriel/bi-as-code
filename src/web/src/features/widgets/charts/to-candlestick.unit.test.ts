import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { ColumnError } from "../value/types";
import { toCandlestick } from "./to-candlestick";

const SPEC = {
  x: "day",
  open: "open",
  high: "high",
  low: "low",
  close: "close",
} as const;
const WITH_VOLUME = { ...SPEC, volume: "volume" } as const;

const FIRST: Row = {
  day: "2026-01-05",
  open: 10,
  high: 14,
  low: 9,
  close: 13,
};
const SECOND: Row = {
  day: "2026-01-06",
  open: 13,
  high: 15,
  low: 11,
  close: 12,
};
const ROWS: readonly Row[] = [FIRST, SECOND];

const LEGS = ["open", "high", "low", "close"] as const;
const BROKEN = [null, undefined, "", "n/a", Number.NaN, Infinity, -Infinity];

describe("toCandlestick", () => {
  it("projects one candle per row in the query's order", () => {
    // Arrange — the fence's `order by` owns the order.

    // Act
    const model = toCandlestick(ROWS, SPEC);

    // Assert
    expect(model.candles).toEqual([
      {
        x: "2026-01-05",
        open: 10,
        high: 14,
        low: 9,
        close: 13,
        volume: undefined,
      },
      {
        x: "2026-01-06",
        open: 13,
        high: 15,
        low: 11,
        close: 12,
        volume: undefined,
      },
    ]);
  });

  it("draws a repeated period twice, because the fence owns aggregation", () => {
    const model = toCandlestick(
      [
        { day: "2026-01-05", open: 10, high: 14, low: 9, close: 13 },
        { day: "2026-01-05", open: 13, high: 16, low: 12, close: 15 },
      ],
      SPEC,
    );

    expect(model.candles.map((candle) => candle.close)).toEqual([13, 15]);
  });

  it("drops a row whose x is null or undefined, keeping its neighbours", () => {
    const model = toCandlestick(
      [
        { day: null, open: 1, high: 2, low: 0, close: 1 },
        { day: "2026-01-06", open: 13, high: 15, low: 11, close: 12 },
        { day: undefined, open: 1, high: 2, low: 0, close: 1 },
      ],
      SPEC,
    );

    expect(model.candles.map((candle) => candle.x)).toEqual(["2026-01-06"]);
  });

  it.each(LEGS)("drops the row when %s is not a finite number", (leg) => {
    for (const broken of BROKEN) {
      // Act
      const model = toCandlestick([{ ...FIRST, [leg]: broken }], SPEC);

      // Assert
      expect(model.candles, `${leg} = ${String(broken)}`).toEqual([]);
    }
  });

  it("reads a numeric string leg as its number", () => {
    const model = toCandlestick([{ ...FIRST, open: "12.5" }], SPEC);

    expect(model.candles[0]?.open).toBe(12.5);
  });

  it("keeps the raw x cell, so a Date stays a Date", () => {
    const day = new Date("2026-01-05T00:00:00Z");

    const model = toCandlestick([{ ...FIRST, day }], SPEC);

    expect(model.candles[0]?.x).toBe(day);
  });

  it("reads volume as undefined when the spec does not bind it", () => {
    const model = toCandlestick([{ ...FIRST, volume: 9_000 }], SPEC);

    expect(model.candles[0]?.volume).toBeUndefined();
  });

  it("reads a finite volume cell", () => {
    const model = toCandlestick([{ ...FIRST, volume: 9_000 }], WITH_VOLUME);

    expect(model.candles[0]?.volume).toBe(9_000);
  });

  it("reads a broken volume as undefined and keeps the candle", () => {
    for (const broken of BROKEN) {
      // Act
      const model = toCandlestick([{ ...FIRST, volume: broken }], WITH_VOLUME);

      // Assert
      expect(model.candles, `volume = ${String(broken)}`).toHaveLength(1);
      expect(model.candles[0]?.volume).toBeUndefined();
    }
  });

  it("returns an empty model for no rows", () => {
    expect(toCandlestick([], WITH_VOLUME)).toEqual({ candles: [] });
  });

  it("returns an empty model when every row is unusable", () => {
    const model = toCandlestick(
      [
        { ...FIRST, high: null },
        { ...SECOND, day: null },
      ],
      SPEC,
    );

    expect(model).toEqual({ candles: [] });
  });

  it.each(["x", ...LEGS] as const)(
    "throws ColumnError when %s names a column the result lacks",
    (prop) => {
      const spec = { ...SPEC, [prop]: "nope" };

      expect(() => toCandlestick(ROWS, spec)).toThrowError(ColumnError);
      expect(() => toCandlestick(ROWS, spec)).toThrowError(
        /"nope".*day.*open.*high.*low.*close/,
      );
    },
  );

  it("throws ColumnError when the bound volume column is missing", () => {
    const spec = { ...WITH_VOLUME, volume: "volume" };

    expect(() => toCandlestick(ROWS, spec)).toThrowError(ColumnError);
    expect(() => toCandlestick(ROWS, spec)).toThrowError(/"volume"/);
  });
});
