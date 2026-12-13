import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Row } from "../../data/types";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { toComboOption, toComboSeries } from "./to-combo-option";
import type { ComboChartProps, ComboMark, ComboMeasure } from "./types";

/**
 * The combo option's assembly invariants, not one page: every declared
 * measure draws exactly once and in measure order, a second axis exists
 * exactly when a measure asks for one, every series reads the axis its
 * descriptor names, and no series loses a point of the shared x domain.
 */

const COLUMNS = ["revenue", "margin", "orders"] as const;
const MARKS: readonly ComboMark[] = ["bar", "line", "area", "scatter"];
const QUARTERS = ["Q1", "Q2", "Q3"] as const;

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });

const rowArb = fc.record({
  quarter: fc.constantFrom(...QUARTERS),
  revenue: finite,
  margin: finite,
  orders: finite,
});

const measuresArb: fc.Arbitrary<readonly ComboMeasure[]> = fc
  .uniqueArray(fc.constantFrom(...COLUMNS), { minLength: 1, maxLength: 3 })
  .chain((columns) =>
    fc.tuple(
      ...columns.map((y) =>
        fc.record({
          y: fc.constant(y),
          mark: fc.constantFrom(...MARKS),
          axis: fc.constantFrom("y1" as const, "y2" as const),
        }),
      ),
    ),
  );

const caseArb = fc.record({
  rows: fc.array(rowArb, { minLength: 1, maxLength: 5 }),
  measures: measuresArb,
});

function props(measures: readonly ComboMeasure[]): ComboChartProps {
  return { data: "quarters", x: "quarter", measures };
}

function optionFor(rows: readonly Row[], measures: readonly ComboMeasure[]) {
  const p = props(measures);
  const model = toComboSeries(rows, { x: p.x, measures });
  return { model, option: toComboOption(model, p, LIGHT_CHART_TOKENS) };
}

interface SeriesProbe {
  readonly name?: string;
  readonly yAxisIndex?: number;
  readonly data?: readonly unknown[];
}

interface OptionProbe {
  readonly yAxis?: readonly unknown[];
  readonly series?: readonly SeriesProbe[];
}

describe("toComboOption invariants", () => {
  it("draws one series per declared measure, in measure order, and no other", () => {
    fc.assert(
      fc.property(caseArb, ({ rows, measures }) => {
        const { option } = optionFor(rows, measures);
        const names = measures.map((measure) => measure.y);

        expect(
          (option as OptionProbe).series?.map((series) => series.name),
        ).toEqual(names);
      }),
    );
  });

  it("has a second axis exactly when a measure declares y2", () => {
    fc.assert(
      fc.property(caseArb, ({ rows, measures }) => {
        const { option } = optionFor(rows, measures);
        const secondAxis = measures.some((measure) => measure.axis === "y2");

        expect((option as OptionProbe).yAxis).toHaveLength(secondAxis ? 2 : 1);
      }),
    );
  });

  it("sends every series to the axis its descriptor names", () => {
    fc.assert(
      fc.property(caseArb, ({ rows, measures }) => {
        const { option } = optionFor(rows, measures);
        const indexes = (option as OptionProbe).series?.map(
          (series) => series.yAxisIndex,
        );

        expect(indexes).toEqual(
          measures.map((measure) => (measure.axis === "y2" ? 1 : 0)),
        );
      }),
    );
  });

  it("keeps one point per x on every series", () => {
    fc.assert(
      fc.property(caseArb, ({ rows, measures }) => {
        const { model, option } = optionFor(rows, measures);
        const domains = (option as OptionProbe).series?.map(
          (series) => series.data?.length,
        );

        expect(domains).toEqual(measures.map(() => model.xDomain.length));
      }),
    );
  });
});
