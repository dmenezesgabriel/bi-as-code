import fc from "fast-check";
import type { Row } from "../../data/types";

/**
 * The row generators every chart projection's property test shares. Each
 * column is mixed on purpose — repeated short names, numbers, nulls — so the
 * invariants meet duplicate cells, absent cells and unusable measures rather
 * than one happy path. Category cells stop at four characters and measures
 * span a narrow band: fast-check shrinks a failure to the smallest row set.
 */

/** A category cell an axis can position, or its absence. */
export type CategoryCell = string | number | null;

/** A measure cell as a result row carries it, usable or not. */
export type MeasureCell = number | string | boolean | null | undefined;

/** One generated row of the two-axes shape most chart fixtures use. */
export type ThreeColumnRow = {
  readonly channel: CategoryCell;
  readonly stage: CategoryCell;
  readonly measure: MeasureCell;
};

export const categoryCellArb: fc.Arbitrary<CategoryCell> = fc.oneof(
  fc.stringMatching(/^[a-z]{1,4}$/),
  fc.integer({ min: -5, max: 5 }),
  fc.constant(null),
);

export const measureArb: fc.Arbitrary<MeasureCell> = fc.oneof(
  fc.integer({ min: -20, max: 20 }),
  fc.stringMatching(/^\d{1,3}$/),
  fc.constantFrom("many", "", " ", "1.5"),
  fc.constantFrom(true, false, null, undefined),
);

export const threeColumnRowArb: fc.Arbitrary<ThreeColumnRow> = fc.record({
  channel: categoryCellArb,
  stage: categoryCellArb,
  measure: measureArb,
});

/**
 * The measure as a chart sees it — spelled out independently of the module
 * under test so an implementation that "usually" coerces the right way fails
 * the comparison first. A blank string, a boolean or null is not a number.
 *
 * @example
 * asNumber("12") // 12
 * asNumber("many") // NaN
 */
export function asNumber(measure: MeasureCell): number {
  if (typeof measure === "number") return measure;
  if (typeof measure === "string" && measure.trim() !== "") {
    return Number(measure);
  }
  return Number.NaN;
}

/** A generated row as the registry hands one over. */
export function toRow<T extends Record<string, unknown>>(row: T): Row {
  return { ...row };
}
