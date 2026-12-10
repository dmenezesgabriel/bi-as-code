import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import { MAX_PIVOT_COLUMNS, PivotError, pivotRows } from "./pivot";

const ROWS: Row[] = [
  { week: "2026-11-30", region: "North", orders: 3 },
  { week: "2026-11-30", region: "South", orders: 2 },
  { week: "2026-12-07", region: "North", orders: 4 },
];

const idOf = (title: string): string => `pivot:text:${title}`;

/**
 * The error's machine-readable reason, so a test branches on what the widget
 * will branch on instead of on message wording.
 */
function reasonOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof PivotError) return error.reason;
    throw error;
  }
  throw new Error("expected pivotRows to throw PivotError");
}

describe("pivotRows sum", () => {
  it("transposes one column into generated columns, summing the measure", () => {
    const result = pivotRows(ROWS, { pivot: "region", value: "orders" });

    expect(result.columns.map((column) => column.title)).toEqual([
      "North",
      "South",
    ]);
    expect(result.columns.map((column) => column.id)).toEqual([
      idOf("North"),
      idOf("South"),
    ]);
    expect(result.rows).toEqual([
      { week: "2026-11-30", [idOf("North")]: 3, [idOf("South")]: 2 },
      { week: "2026-12-07", [idOf("North")]: 4, [idOf("South")]: 0 },
    ]);
  });

  it("sums duplicate rows into one cell", () => {
    const result = pivotRows(
      [
        { week: "w1", region: "North", orders: 2 },
        { week: "w1", region: "North", orders: 5 },
      ],
      { pivot: "region", value: "orders" },
    );

    expect(result.rows).toEqual([{ week: "w1", [idOf("North")]: 7 }]);
  });

  it("skips a null measure and defaults an unobserved combination to zero", () => {
    const result = pivotRows(
      [
        { week: "w1", region: "North", orders: null },
        { week: "w1", region: "South", orders: 4 },
      ],
      { pivot: "region", value: "orders" },
    );

    expect(result.rows).toEqual([
      { week: "w1", [idOf("North")]: 0, [idOf("South")]: 4 },
    ]);
  });

  it("keeps row keys in first-appearance order", () => {
    const result = pivotRows(
      [
        { week: "w2", region: "North", orders: 1 },
        { week: "w1", region: "South", orders: 1 },
        { week: "w2", region: "South", orders: 1 },
      ],
      { pivot: "region", value: "orders" },
    );

    expect(result.rows.map((row) => row.week)).toEqual(["w2", "w1"]);
  });

  it("puts every column except the pivot and measure in the row keys", () => {
    const result = pivotRows([{ region: "North", week: "w1", orders: 1 }], {
      pivot: "region",
      value: "orders",
    });

    expect(Object.keys(result.rows[0]!)).toEqual(["week", idOf("North")]);
  });

  it("produces one total row when the pivot and measure are the only columns", () => {
    const result = pivotRows(
      [
        { region: "North", orders: 3 },
        { region: "South", orders: 2 },
      ],
      { pivot: "region", value: "orders" },
    );

    expect(result.rows).toEqual([{ [idOf("North")]: 3, [idOf("South")]: 2 }]);
  });

  it("drops rows whose pivot value is null or undefined", () => {
    const result = pivotRows(
      [
        { week: "w1", region: null, orders: 3 },
        { week: "w2", region: "North", orders: 1 },
      ],
      { pivot: "region", value: "orders" },
    );

    expect(result.rows.map((row) => row.week)).toEqual(["w2"]);
    expect(result.columns.map((column) => column.title)).toEqual(["North"]);
  });

  it("returns no rows and no columns when every pivot value is null", () => {
    const result = pivotRows(
      [
        { week: "w1", region: null, orders: 3 },
        { week: "w2", region: undefined, orders: 1 },
      ],
      { pivot: "region", value: "orders" },
    );

    expect(result).toEqual({ rows: [], columns: [] });
  });
});

describe("pivotRows column order", () => {
  it("sorts numeric pivot values numerically, not as text", () => {
    const result = pivotRows(
      [
        { week: "w1", bucket: 10, orders: 1 },
        { week: "w1", bucket: 2, orders: 1 },
        { week: "w1", bucket: 1, orders: 1 },
      ],
      { pivot: "bucket", value: "orders" },
    );

    expect(result.columns.map((column) => column.title)).toEqual([
      "1",
      "2",
      "10",
    ]);
  });

  it("sorts date pivot values chronologically", () => {
    const result = pivotRows(
      [
        { week: "w1", day: new Date(Date.UTC(2026, 11, 7)), orders: 1 },
        { week: "w1", day: new Date(Date.UTC(2026, 11, 1)), orders: 1 },
      ],
      { pivot: "day", value: "orders" },
    );

    expect(result.columns.map((column) => column.title)).toEqual([
      "2026-12-01",
      "2026-12-07",
    ]);
  });
});

describe("pivotRows count", () => {
  it("counts non-null measure values instead of adding them", () => {
    const result = pivotRows(
      [
        { week: "w1", region: "North", orders: 2 },
        { week: "w1", region: "North", orders: null },
        { week: "w1", region: "South", orders: 5 },
      ],
      { pivot: "region", value: "orders", agg: "count" },
    );

    expect(result.rows).toEqual([
      { week: "w1", [idOf("North")]: 1, [idOf("South")]: 1 },
    ]);
  });

  it("counts a non-numeric measure without rejecting it", () => {
    const result = pivotRows(
      [
        { week: "w1", region: "North", status: "paid" },
        { week: "w1", region: "North", status: "due" },
        { week: "w1", region: "South", status: null },
      ],
      { pivot: "region", value: "status", agg: "count" },
    );

    expect(result.rows).toEqual([
      { week: "w1", [idOf("North")]: 2, [idOf("South")]: 0 },
    ]);
  });
});

describe("pivotRows row keys", () => {
  const ORDER_LOG: Row[] = [
    { order_date: "2026-07-06", week: 1, region: "North", orders: 14 },
    { order_date: "2026-07-06", week: 1, region: "South", orders: 8 },
    { order_date: "2026-07-13", week: 2, region: "North", orders: 13 },
  ];

  it("keeps only the keys a spec names, leaving a filter column out", () => {
    const result = pivotRows(ORDER_LOG, {
      pivot: "region",
      value: "orders",
      keys: ["week"],
    });

    expect(result.rows).toEqual([
      { week: 1, [idOf("North")]: 14, [idOf("South")]: 8 },
      { week: 2, [idOf("North")]: 13, [idOf("South")]: 0 },
    ]);
    expect(Object.keys(result.rows[0]!)).toEqual([
      "week",
      idOf("North"),
      idOf("South"),
    ]);
  });

  it("keeps the named key order when several keys are given", () => {
    const result = pivotRows(
      [{ region: "North", week: 1, day: "d1", orders: 2 }],
      {
        pivot: "region",
        value: "orders",
        keys: ["day", "week"],
      },
    );

    expect(Object.keys(result.rows[0]!)).toEqual([
      "day",
      "week",
      idOf("North"),
    ]);
  });

  it("drops a key named twice", () => {
    const result = pivotRows(ORDER_LOG, {
      pivot: "region",
      value: "orders",
      keys: ["week", "week"],
    });

    expect(Object.keys(result.rows[0]!)).toEqual([
      "week",
      idOf("North"),
      idOf("South"),
    ]);
  });

  it("names a key the result lacks and the available columns", () => {
    const run = () =>
      pivotRows(ORDER_LOG, {
        pivot: "region",
        value: "orders",
        keys: ["day"],
      });

    expect(reasonOf(run)).toBe("unknown-key");
    expect(run).toThrow(
      'row key "day" is not in the result — available: order_date, week, region, orders',
    );
  });

  it("rejects the pivot column as a key, naming the columns left", () => {
    const run = () =>
      pivotRows(ORDER_LOG, {
        pivot: "region",
        value: "orders",
        keys: ["region"],
      });

    expect(reasonOf(run)).toBe("reserved-key");
    expect(run).toThrow('row key "region" is the pivot column');
    expect(run).toThrow("expected any of: order_date, week");
  });

  it("rejects the measure as a key", () => {
    const run = () =>
      pivotRows(ORDER_LOG, {
        pivot: "region",
        value: "orders",
        keys: ["orders"],
      });

    expect(reasonOf(run)).toBe("reserved-key");
    expect(run).toThrow('row key "orders" is the measure');
    expect(run).toThrow("expected any of: order_date, week");
  });
});

describe("pivotRows validation", () => {
  it("returns an empty result for an empty result without validating the spec", () => {
    expect(
      pivotRows([], {
        pivot: "missing",
        value: "missing",
        agg: "median" as never,
      }),
    ).toEqual({ rows: [], columns: [] });
  });

  it("names an unknown pivot column and the available ones", () => {
    const run = () => pivotRows(ROWS, { pivot: "regions", value: "orders" });

    expect(reasonOf(run)).toBe("unknown-pivot");
    expect(run).toThrow(
      'column "regions" is not in the result — available: week, region, orders',
    );
  });

  it("names an unknown measure column", () => {
    const run = () => pivotRows(ROWS, { pivot: "region", value: "revenue" });

    expect(reasonOf(run)).toBe("unknown-value");
    expect(run).toThrow('column "revenue" is not in the result');
  });

  it("rejects an aggregate it does not implement, listing the ones it does", () => {
    const run = () =>
      pivotRows(ROWS, {
        pivot: "region",
        value: "orders",
        agg: "median" as never,
      });

    expect(reasonOf(run)).toBe("unknown-aggregate");
    expect(run).toThrow("expected one of: sum, count");
  });

  it("rejects a non-numeric value under sum, naming it and the count escape", () => {
    const run = () =>
      pivotRows([{ week: "w1", region: "North", status: "paid" }], {
        pivot: "region",
        value: "status",
      });

    expect(reasonOf(run)).toBe("non-numeric-measure");
    expect(run).toThrow('sum of "status" cannot add "paid"');
    expect(run).toThrow("finite number");
    expect(run).toThrow('agg="count"');
  });

  it("rejects a non-finite number under sum", () => {
    const run = () =>
      pivotRows(
        [{ week: "w1", region: "North", orders: Number.POSITIVE_INFINITY }],
        { pivot: "region", value: "orders" },
      );

    expect(reasonOf(run)).toBe("non-numeric-measure");
  });

  it("caps the generated columns and names the count and the limit", () => {
    const rows = Array.from({ length: MAX_PIVOT_COLUMNS + 1 }, (_, index) => ({
      week: "w1",
      region: `r${index}`,
      orders: 1,
    }));
    const run = () => pivotRows(rows, { pivot: "region", value: "orders" });

    expect(reasonOf(run)).toBe("too-many-columns");
    expect(run).toThrow("101");
    expect(run).toThrow("limit");
  });
});
