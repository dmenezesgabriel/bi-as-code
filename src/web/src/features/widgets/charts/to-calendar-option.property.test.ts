import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { LIGHT_CHART_TOKENS } from "./chart-tokens.fixture";
import { toCalendar } from "./to-calendar";
import { toCalendarOption } from "./to-calendar-option";
import type { CalendarHeatmapProps } from "./types";

/**
 * The calendar option's invariants, not one example: one calendar and one
 * series per year of the model, every day in exactly one series, no series
 * item outside its calendar's year, and a colour strip that never spans a
 * value the model does not hold.
 */

const PROPS = {
  data: "q",
  date: "order_date",
  value: "orders",
} as const satisfies CalendarHeatmapProps;

type OptionShape = {
  baseOption?: {
    calendar?: { range?: string }[];
    series?: { calendarIndex?: number; data?: unknown[] }[];
    visualMap?: { min?: number; max?: number };
  };
};

const dayArb = fc.date({
  min: new Date("2024-01-01T00:00:00Z"),
  max: new Date("2026-12-31T00:00:00Z"),
  noInvalidDate: true,
});

const rowsArb = fc.array(
  fc.record({
    order_date: dayArb,
    orders: fc.integer({ min: -5, max: 30 }),
  }),
  { maxLength: 40 },
);

/** A model the projection would produce from the same rows. */
const modelArb = rowsArb.map((rows) => toCalendar(rows, PROPS));

describe("toCalendarOption invariants", () => {
  it("draws one calendar and one series per year", () => {
    fc.assert(
      fc.property(
        modelArb,
        fc.integer({ min: 120, max: 900 }),
        (model, height) => {
          // Act
          const opt = toCalendarOption(
            model,
            { ...PROPS, height },
            LIGHT_CHART_TOKENS,
          ) as OptionShape;

          // Assert
          expect(opt.baseOption?.calendar).toHaveLength(model.years.length);
          expect(opt.baseOption?.series).toHaveLength(model.years.length);
          expect(opt.baseOption?.calendar?.map((c) => c.range)).toEqual(
            model.years.map(String),
          );
          expect(opt.baseOption?.series?.map((s) => s.calendarIndex)).toEqual(
            model.years.map((_, index) => index),
          );
        },
      ),
    );
  });

  it("places every day in exactly one series, the one for its year", () => {
    fc.assert(
      fc.property(modelArb, (model) => {
        // Act
        const opt = toCalendarOption(
          model,
          { ...PROPS, height: 300 },
          LIGHT_CHART_TOKENS,
        ) as OptionShape;
        const series = opt.baseOption?.series ?? [];
        const drawn = series.flatMap((entry) =>
          (entry.data ?? []).map((item) => {
            const [day, value] = item as [string, number];
            return { day, value, year: model.years[entry.calendarIndex ?? -1] };
          }),
        );

        // Assert
        expect(drawn).toHaveLength(model.days.length);
        for (const { day, value, year } of drawn) {
          expect(day.startsWith(`${year}-`)).toBe(true);
          expect(model.days).toContainEqual({ day, value });
        }
        expect(new Set(drawn.map((entry) => entry.day)).size).toBe(
          model.days.length,
        );
      }),
    );
  });

  it("never spans a value the model does not hold", () => {
    fc.assert(
      fc.property(modelArb, (model) => {
        // Act
        const opt = toCalendarOption(
          model,
          { ...PROPS, height: 300 },
          LIGHT_CHART_TOKENS,
        ) as OptionShape;

        // Assert
        if (model.days.length === 0) return;
        expect(opt.baseOption?.visualMap?.min).toBe(model.min);
        expect(opt.baseOption?.visualMap?.max).toBe(model.max);
      }),
    );
  });
});
