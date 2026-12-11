import type { Row } from "../../data/types";
import { assertColumns, toY } from "./to-series";
import type { Candle, CandlestickModel, CandlestickSpec } from "./types";

/** The four legs read together, so a broken one drops the whole row. */
interface CandleLegs {
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
}

/**
 * Projects result rows into the candles a candlestick chart draws.
 * `x`/`open`/`high`/`low`/`close` (and an optional `volume`) name result
 * columns; a miss throws `ColumnError` naming it and listing the available
 * ones. The fence owns the SQL, so this never groups, sorts or sums: one
 * candle per row in the query's order, so a repeated x draws twice. A row is
 * dropped when its x is null (no axis position) or any leg is not finite
 * (a candle missing a leg would lie about the range); a volume that is
 * absent, non-finite or unbound reads `undefined` and never suppresses the
 * candle.
 *
 * @example
 * toCandlestick(rows, { x: "day", open: "open", high: "high", low: "low",
 *   close: "close", volume: "shares" })
 * // { candles: [{ x: "2026-01-05", open: 10, high: 14, low: 9, close: 13,
 * //              volume: 9_000 }] }
 */
export function toCandlestick(
  rows: readonly Row[],
  spec: CandlestickSpec,
): CandlestickModel {
  if (rows.length === 0) return { candles: [] };
  assertColumns(rows[0] ?? {}, spec.x, columnsOf(spec));
  const candles: Candle[] = [];
  for (const row of rows) {
    const candle = candleOf(row, spec);
    if (candle !== undefined) candles.push(candle);
  }
  return { candles };
}

/** The columns the spec binds, in the order a `ColumnError` lists them. */
function columnsOf(spec: CandlestickSpec): readonly string[] {
  const legs = [spec.open, spec.high, spec.low, spec.close];
  if (spec.volume === undefined) return legs;
  return [...legs, spec.volume];
}

/** One row as a candle, or `undefined` when the row cannot draw honestly. */
function candleOf(row: Row, spec: CandlestickSpec): Candle | undefined {
  const x = row[spec.x];
  if (x === null || x === undefined) return undefined;
  const legs = legsOf(row, spec);
  if (legs === undefined) return undefined;
  return { x, ...legs, volume: volumeOf(row, spec) };
}

/** The four legs, or `undefined` when any of them is not a finite number. */
function legsOf(row: Row, spec: CandlestickSpec): CandleLegs | undefined {
  const open = toY(row[spec.open]);
  const high = toY(row[spec.high]);
  const low = toY(row[spec.low]);
  const close = toY(row[spec.close]);
  if (open === null || high === null || low === null || close === null) {
    return undefined;
  }
  return { open, high, low, close };
}

/** The volume band's height, `undefined` when unbound or non-finite. */
function volumeOf(row: Row, spec: CandlestickSpec): number | undefined {
  if (spec.volume === undefined) return undefined;
  return toY(row[spec.volume]) ?? undefined;
}
