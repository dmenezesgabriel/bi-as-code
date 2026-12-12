import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { ColumnError, LabelError } from "../value/types";
import type { WaterfallModel, WaterfallStep } from "./types";
import { toWaterfall } from "./to-waterfall";

const PLAIN = { x: "step", y: "amount" } as const;
const MARKED = { ...PLAIN, barType: "kind" } as const;
const CHANGES = { ...PLAIN, total: false } as const;

/** The PRD's bridge: an opening total, three movements, a null closing total. */
const BRIDGE: readonly Row[] = [
  { step: "Opening", amount: 1000, kind: "total" },
  { step: "New", amount: 300, kind: "change" },
  { step: "Upsell", amount: 150, kind: null },
  { step: "Churn", amount: -200, kind: "change" },
  { step: "Closing", amount: null, kind: "Total" },
];

const USELESS = [null, undefined, "", "  ", "n/a", Number.NaN, Infinity];

const step = (
  x: unknown,
  kind: WaterfallStep["kind"],
  value: number,
  start: number,
  end: number,
): WaterfallStep => ({ x, kind, value, start, end, isComputedTotal: false });

const computed = (label: string, value: number): WaterfallStep => ({
  x: label,
  kind: "total",
  value,
  start: 0,
  end: value,
  isComputedTotal: true,
});

describe("toWaterfall changes", () => {
  it("adds each change to the running total, starting at zero", () => {
    // Arrange — the fence's `order by` owns the order and the aggregation.

    // Act
    const model = toWaterfall(
      [
        { step: "A", amount: 100 },
        { step: "B", amount: -30 },
        { step: "C", amount: 50 },
      ],
      CHANGES,
    );

    // Assert
    expect(model).toEqual({
      steps: [
        step("A", "increase", 100, 0, 100),
        step("B", "decrease", -30, 100, 70),
        step("C", "increase", 50, 70, 120),
      ],
    });
  });

  it("marks a negative change as a decrease and a zero or positive one as an increase", () => {
    const model = toWaterfall(
      [
        { step: "Flat", amount: 0 },
        { step: "Up", amount: 5 },
        { step: "Down", amount: -5 },
      ],
      CHANGES,
    );

    expect(model.steps.map((s) => s.kind)).toEqual([
      "increase",
      "increase",
      "decrease",
    ]);
  });

  it("keeps the query's order", () => {
    const model = toWaterfall(
      [
        { step: "Z", amount: 1 },
        { step: "A", amount: 2 },
        { step: "M", amount: 3 },
      ],
      CHANGES,
    );

    expect(model.steps.map((s) => s.x)).toEqual(["Z", "A", "M"]);
  });

  it("reads a numeric string as its number", () => {
    const model = toWaterfall([{ step: "A", amount: "12.5" }], CHANGES);

    expect(model.steps[0]).toMatchObject({ value: 12.5, end: 12.5 });
  });

  it("keeps the raw x cell, so a Date stays a Date", () => {
    const period = new Date("2026-01-05T00:00:00Z");

    const model = toWaterfall([{ step: period, amount: 5 }], CHANGES);

    expect(model.steps[0]?.x).toBe(period);
  });

  it("drops a row with no x, because a bar with no label has no position", () => {
    const model = toWaterfall(
      [
        { step: null, amount: 100 },
        { step: "B", amount: -30 },
        { step: undefined, amount: 100 },
      ],
      CHANGES,
    );

    expect(model.steps).toEqual([step("B", "decrease", -30, 0, -30)]);
  });

  it.each(USELESS)(
    "drops a change whose value is %s, leaving the running total where it was",
    (broken) => {
      // Act
      const model = toWaterfall(
        [
          { step: "A", amount: 40 },
          { step: "Broken", amount: broken },
          { step: "C", amount: 10 },
        ],
        CHANGES,
      );

      // Assert
      expect(model.steps.map((s) => [s.x, s.start, s.end])).toEqual([
        ["A", 0, 40],
        ["C", 40, 50],
      ]);
    },
  );
});

describe("toWaterfall total bars", () => {
  it("marks total and subtotal rows from a bar_type column, case-insensitively", () => {
    const model = toWaterfall(
      [
        { step: "A", amount: 10, kind: " TOTAL " },
        { step: "B", amount: 5, kind: "change" },
        { step: "C", amount: 40, kind: "Subtotal" },
        { step: "D", amount: 25, kind: "total" },
      ],
      MARKED,
    );

    expect(model.steps).toEqual([
      step("A", "total", 10, 0, 10),
      step("B", "increase", 5, 10, 15),
      step("C", "total", 40, 0, 40),
      step("D", "total", 25, 0, 25),
    ]);
  });

  it("resets the running total at a total bar and spans the bar from zero", () => {
    const model = toWaterfall(
      [
        { step: "Opening", amount: 1000, kind: "total" },
        { step: "New", amount: 300, kind: "change" },
        { step: "Restated", amount: 500, kind: "total" },
        { step: "After", amount: 20, kind: "change" },
      ],
      { ...MARKED, total: false },
    );

    expect(model.steps).toEqual([
      step("Opening", "total", 1000, 0, 1000),
      step("New", "increase", 300, 1000, 1300),
      step("Restated", "total", 500, 0, 500),
      step("After", "increase", 20, 500, 520),
    ]);
  });

  it.each(USELESS)(
    "takes the running total for a total whose value is %s",
    (broken) => {
      // Act
      const model = toWaterfall(
        [
          { step: "Opening", amount: 1000, kind: "total" },
          { step: "New", amount: 300, kind: "change" },
          { step: "Closing", amount: broken, kind: "total" },
        ],
        { ...MARKED, total: false },
      );

      // Assert
      expect(model.steps[2]).toEqual(step("Closing", "total", 1300, 0, 1300));
    },
  );

  it("marks the rows a totals list names, matched on the raw x cell", () => {
    const model = toWaterfall(
      [
        { step: "Opening", amount: 1000 },
        { step: "New", amount: 300 },
        { step: "Closing", amount: null },
      ],
      { ...PLAIN, totals: ["Opening", "Closing"] },
    );

    expect(model.steps).toEqual([
      step("Opening", "total", 1000, 0, 1000),
      step("New", "increase", 300, 1000, 1300),
      step("Closing", "total", 1300, 0, 1300),
    ]);
  });

  it("matches a totals label against a numeric x cell's text", () => {
    const model = toWaterfall([{ step: 1, amount: 100 }], {
      ...PLAIN,
      totals: ["1"],
    });

    expect(model.steps[0]).toEqual(step(1, "total", 100, 0, 100));
  });

  it("throws naming a totals entry that matches no bar and the labels that exist", () => {
    expect(() =>
      toWaterfall(
        [
          { step: "Opening", amount: 1000 },
          { step: "New", amount: 300 },
        ],
        { ...PLAIN, totals: ["Nope"] },
      ),
    ).toThrowError(LabelError);
    expect(() =>
      toWaterfall(
        [
          { step: "Opening", amount: 1000 },
          { step: "New", amount: 300 },
        ],
        { ...PLAIN, totals: ["Nope"] },
      ),
    ).toThrowError(/label "Nope".*Opening, New/);
  });
});

describe("toWaterfall the appended total", () => {
  it("appends a computed total equal to the last running total", () => {
    const model = toWaterfall(
      [
        { step: "A", amount: 100 },
        { step: "B", amount: -30 },
        { step: "C", amount: 50 },
      ],
      PLAIN,
    );

    expect(model.steps.at(-1)).toEqual(computed("Total", 120));
    expect(model.steps).toHaveLength(4);
  });

  it("names the appended total with totalLabel", () => {
    const model = toWaterfall([{ step: "A", amount: 100 }], {
      ...PLAIN,
      totalLabel: "Closing cash",
    });

    expect(model.steps.at(-1)?.x).toBe("Closing cash");
  });

  it("draws no computed total when the last row is already a total", () => {
    const model = toWaterfall(BRIDGE, MARKED);

    expect(model.steps.map((s) => s.isComputedTotal)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(model.steps.at(-1)).toEqual(step("Closing", "total", 1250, 0, 1250));
  });

  it("appends nothing when the only row is a total", () => {
    const model = toWaterfall(
      [{ step: "Only", amount: 10, kind: "total" }],
      MARKED,
    );

    expect(model.steps).toEqual([step("Only", "total", 10, 0, 10)]);
  });

  it("draws no computed total when total is false", () => {
    const model = toWaterfall([{ step: "A", amount: 100 }], {
      ...PLAIN,
      total: false,
    });

    expect(model.steps).toEqual([step("A", "increase", 100, 0, 100)]);
  });
});

describe("toWaterfall binding and empty states", () => {
  it.each(["x", "y", "barType"] as const)(
    "throws ColumnError when %s names a column the result lacks",
    (prop) => {
      // Arrange
      const spec = { ...MARKED, [prop]: "nope" };

      // Act / Assert
      expect(() => toWaterfall(BRIDGE, spec)).toThrowError(ColumnError);
      expect(() => toWaterfall(BRIDGE, spec)).toThrowError(
        /"nope".*step, amount, kind/,
      );
    },
  );

  it("returns an empty model for no rows, even with totals bound", () => {
    const model: WaterfallModel = toWaterfall([], {
      ...PLAIN,
      totals: ["Nope"],
    });

    expect(model).toEqual({ steps: [] });
  });

  it("returns an empty model when every row is unusable", () => {
    const model = toWaterfall(
      [
        { step: null, amount: 10 },
        { step: "Broken", amount: null },
      ],
      CHANGES,
    );

    expect(model).toEqual({ steps: [] });
  });
});
