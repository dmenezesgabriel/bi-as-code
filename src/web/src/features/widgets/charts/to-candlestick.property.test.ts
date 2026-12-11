import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  asNumber,
  categoryCellArb,
  measureArb,
  toRow,
  type CategoryCell,
  type MeasureCell,
} from "./property-rows.fixture";
import { toCandlestick } from "./to-candlestick";

/**
 * The candlestick projection's invariants, not one example: a row draws
 * exactly when its x has a position and every leg is finite, the candles keep
 * the query's order, no leg a candle carries is non-finite, a broken volume
 * never suppresses a candle, and the projection is deterministic.
 */

const SPEC = {
  x: "day",
  open: "open",
  high: "high",
  low: "low",
  close: "close",
  volume: "volume",
} as const;

/** A candle measure as a result row carries it, including the non-finite edges. */
const candleMeasureArb: fc.Arbitrary<MeasureCell> = fc.oneof(
  measureArb,
  fc.constantFrom(Number.NaN, Infinity, -Infinity),
);

type CandleRow = {
  readonly day: CategoryCell;
  readonly open: MeasureCell;
  readonly high: MeasureCell;
  readonly low: MeasureCell;
  readonly close: MeasureCell;
  readonly volume: MeasureCell;
};

const candleRowArb: fc.Arbitrary<CandleRow> = fc.record({
  day: categoryCellArb,
  open: candleMeasureArb,
  high: candleMeasureArb,
  low: candleMeasureArb,
  close: candleMeasureArb,
  volume: candleMeasureArb,
});

/** The rule spelled independently of the module: a position and four finite legs. */
function draws(row: CandleRow): boolean {
  if (row.day === null) return false;
  return [row.open, row.high, row.low, row.close].every((leg) =>
    Number.isFinite(asNumber(leg)),
  );
}

describe("toCandlestick invariants", () => {
  it("draws exactly the usable rows, in the query's order", () => {
    fc.assert(
      fc.property(fc.array(candleRowArb), (rows) => {
        // Act
        const model = toCandlestick(rows.map(toRow), SPEC);

        // Assert
        expect(model.candles.map((candle) => candle.x)).toEqual(
          rows.filter(draws).map((row) => row.day),
        );
      }),
    );
  });

  it("carries finite legs and a finite or absent volume on every candle", () => {
    fc.assert(
      fc.property(fc.array(candleRowArb), (rows) => {
        // Act
        const model = toCandlestick(rows.map(toRow), SPEC);

        // Assert
        for (const candle of model.candles) {
          expect(Number.isFinite(candle.open)).toBe(true);
          expect(Number.isFinite(candle.high)).toBe(true);
          expect(Number.isFinite(candle.low)).toBe(true);
          expect(Number.isFinite(candle.close)).toBe(true);
          const volumeIsUsable =
            candle.volume === undefined || Number.isFinite(candle.volume);
          expect(volumeIsUsable).toBe(true);
        }
      }),
    );
  });

  it("projects the same model twice and never mutates the rows", () => {
    fc.assert(
      fc.property(fc.array(candleRowArb), (rows) => {
        // Arrange
        const resultRows = rows.map(toRow);

        // Act
        const first = toCandlestick(resultRows, SPEC);
        const second = toCandlestick(resultRows, SPEC);

        // Assert
        expect(second).toEqual(first);
        expect(resultRows).toEqual(rows.map(toRow));
      }),
    );
  });
});
