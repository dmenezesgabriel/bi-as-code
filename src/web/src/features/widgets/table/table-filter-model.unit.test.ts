import { describe, expect, it } from "vitest";
import type { Row } from "../../data/types";
import {
  columnKind,
  conditionPredicate,
  describeCondition,
  describeFilterState,
  deserializeTableFilter,
  distinctValues,
  EMPTY_TABLE_FILTER,
  filterableColumns,
  normalizeTableFilter,
  reconcileTableFilter,
  removeCondition,
  serializeTableFilter,
  setCondition,
  tableFilterClause,
  type NumberColumnCondition,
  type TableFilterState,
} from "./table-filter-model";

const source = {};

const ROWS: Row[] = [
  { region: "West", amount: 42, ordered: new Date("2026-01-05"), active: true },
  {
    region: "North",
    amount: 40,
    ordered: new Date("2026-01-06"),
    active: false,
  },
  { region: "West", amount: 45, ordered: new Date("2026-01-07"), active: true },
  { region: null, amount: null, ordered: null, active: null },
];

const region = (values: string[]) =>
  ({ column: "region", kind: "text", values }) as const;
const amount = (min: number | undefined, max: number | undefined) =>
  ({ column: "amount", kind: "number", min, max }) as const;
const ordered = (from: string | undefined, to: string | undefined) =>
  ({ column: "ordered", kind: "date", from, to }) as const;

describe("columnKind", () => {
  it("names text, number, bigint and date values", () => {
    expect(columnKind("West")).toBe("text");
    expect(columnKind(42)).toBe("number");
    expect(columnKind(42n)).toBe("number");
    expect(columnKind(new Date("2026-01-05"))).toBe("date");
  });

  it("names no kind for booleans, nullish values and objects", () => {
    expect(columnKind(true)).toBeUndefined();
    expect(columnKind(null)).toBeUndefined();
    expect(columnKind(undefined)).toBeUndefined();
    expect(columnKind({})).toBeUndefined();
  });
});

describe("filterableColumns", () => {
  it("lists the result's text, number and date columns in result order", () => {
    expect(filterableColumns(ROWS)).toEqual([
      { column: "region", kind: "text" },
      { column: "amount", kind: "number" },
      { column: "ordered", kind: "date" },
    ]);
  });

  it("skips boolean columns and columns whose every cell is null", () => {
    expect(
      filterableColumns([{ active: true, empty: null, name: "West" }]),
    ).toEqual([{ column: "name", kind: "text" }]);
  });

  it("returns nothing for an empty result", () => {
    expect(filterableColumns([])).toEqual([]);
  });
});

describe("distinctValues", () => {
  it("counts each non-null value once and sorts by value", () => {
    expect(distinctValues(ROWS, "region")).toEqual([
      { value: "North", count: 1 },
      { value: "West", count: 2 },
    ]);
  });

  it("stringifies numeric values", () => {
    expect(distinctValues(ROWS, "amount")).toEqual([
      { value: "40", count: 1 },
      { value: "42", count: 1 },
      { value: "45", count: 1 },
    ]);
  });
});

describe("normalizeTableFilter", () => {
  it("drops empty conditions and duplicate columns", () => {
    expect(
      normalizeTableFilter({
        conditions: [
          region([]),
          amount(undefined, undefined),
          ordered("", undefined),
          region(["West"]),
          region(["North"]),
        ],
      }),
    ).toEqual({ conditions: [region(["West"])] });
  });

  it("drops a reversed numeric or date range rather than filtering everything out", () => {
    expect(
      normalizeTableFilter({
        conditions: [amount(45, 40), ordered("2026-02-01", "2026-01-01")],
      }),
    ).toEqual(EMPTY_TABLE_FILTER);
  });

  it("dedupes text values and drops empty strings", () => {
    expect(
      normalizeTableFilter({ conditions: [region(["West", "West", ""])] }),
    ).toEqual({ conditions: [region(["West"])] });
  });

  it("drops a malformed condition", () => {
    expect(
      normalizeTableFilter({
        conditions: [
          { column: "", kind: "text", values: ["West"] },
          { column: "amount", kind: "number", min: Number.NaN },
        ] as never,
      }),
    ).toEqual(EMPTY_TABLE_FILTER);
  });
});

describe("reconcileTableFilter", () => {
  const state: TableFilterState = {
    conditions: [
      region(["West"]),
      amount(40, 45),
      ordered("2026-01-01", "2026-02-01"),
    ],
  };

  it("keeps a condition whose column still has the same kind", () => {
    expect(reconcileTableFilter(state, ROWS)).toEqual(state);
  });

  it("drops a column the result lacks and a column whose kind changed", () => {
    expect(
      reconcileTableFilter(
        {
          conditions: [
            region(["West"]),
            { column: "region", kind: "number", min: 1, max: 2 },
            { column: "gone", kind: "text", values: ["x"] },
          ],
        },
        ROWS,
      ),
    ).toEqual({ conditions: [region(["West"])] });
  });

  it("leaves the state alone before the result's columns are known", () => {
    expect(reconcileTableFilter(state, [])).toEqual(state);
  });
});

describe("URL codec", () => {
  it("serializes a non-empty state as JSON and an empty one as no param", () => {
    expect(serializeTableFilter({ conditions: [region(["West"])] })).toBe(
      '{"conditions":[{"column":"region","kind":"text","values":["West"]}]}',
    );
    expect(serializeTableFilter(EMPTY_TABLE_FILTER)).toBeUndefined();
    expect(serializeTableFilter(undefined)).toBeUndefined();
  });

  it("round-trips a state through JSON", () => {
    const state: TableFilterState = {
      conditions: [
        region(["West", "North"]),
        amount(40, 45),
        ordered("2026-01-01", undefined),
      ],
    };
    expect(deserializeTableFilter(serializeTableFilter(state)!)).toEqual(state);
  });

  it("reads malformed JSON and unknown shapes as no filter", () => {
    expect(deserializeTableFilter("region=West")).toBeUndefined();
    expect(deserializeTableFilter("{}")).toBeUndefined();
    expect(deserializeTableFilter('{"conditions":"West"}')).toBeUndefined();
  });

  it("keeps the valid conditions of a partly stale URL", () => {
    expect(
      deserializeTableFilter(
        JSON.stringify({
          conditions: [
            { column: "region", kind: "text", values: ["West"] },
            { column: "amount", kind: "number", min: 45, max: 40 },
            { column: "active", kind: "boolean", value: true },
          ],
        }),
      ),
    ).toEqual({ conditions: [region(["West"])] });
  });
});

describe("conditionPredicate", () => {
  it("binds text values as IN", () => {
    expect(conditionPredicate(region(["West", "North"]), { source })).toEqual({
      sql: '"region" IN (?, ?)',
      params: ["West", "North"],
    });
  });

  it("binds a numeric range as BETWEEN and a half range as one comparison", () => {
    expect(conditionPredicate(amount(40, 45), { source })).toEqual({
      sql: '"amount" BETWEEN ? AND ?',
      params: [40, 45],
    });
    expect(conditionPredicate(amount(40, undefined), { source })).toEqual({
      sql: '"amount" >= ?',
      params: [40],
    });
    expect(conditionPredicate(amount(undefined, 45), { source })).toEqual({
      sql: '"amount" <= ?',
      params: [45],
    });
  });

  it("binds a date range as BETWEEN", () => {
    expect(
      conditionPredicate(ordered("2026-01-01", "2026-01-31"), { source }),
    ).toEqual({
      sql: '"ordered" BETWEEN ? AND ?',
      params: ["2026-01-01", "2026-01-31"],
    });
  });

  it("clears an empty or reversed condition", () => {
    expect(conditionPredicate(region([]), { source })).toBeUndefined();
    expect(
      conditionPredicate(amount(undefined, undefined), { source }),
    ).toBeUndefined();
    expect(conditionPredicate(amount(45, 40), { source })).toBeUndefined();
    expect(
      conditionPredicate(ordered("2026-02-01", "2026-01-01"), { source }),
    ).toBeUndefined();
  });

  it("quotes a column name so it cannot break out of its slot", () => {
    expect(
      conditionPredicate(
        { column: 'odd"name', kind: "text", values: ["x"] },
        { source },
      ),
    ).toEqual({ sql: '"odd""name" IN (?)', params: ["x"] });
  });
});

describe("tableFilterClause", () => {
  it("ANDs the conditions and lists every filtered column", () => {
    expect(
      tableFilterClause(
        { conditions: [region(["West"]), amount(40, 45)] },
        { source },
      ),
    ).toEqual({
      source,
      clients: undefined,
      fields: ["region", "amount"],
      value: { conditions: [region(["West"]), amount(40, 45)] },
      predicate: {
        sql: '("region" IN (?)) AND ("amount" BETWEEN ? AND ?)',
        params: ["West", 40, 45],
      },
    });
  });

  it("publishes a predicate-less clause when no condition survives", () => {
    const clause = tableFilterClause(
      { conditions: [amount(45, 40)] },
      { source },
    );
    expect(clause.predicate).toBeNull();
    expect(clause.fields).toEqual([]);
  });
});

describe("condition summaries", () => {
  it("reads a text set as 'is …'", () => {
    expect(describeCondition(region(["West", "North"]))).toBe("is West, North");
  });

  it("reads a range with en dashes and open ends as ≥/≤", () => {
    expect(describeCondition(amount(40, 45))).toBe("40–45");
    expect(describeCondition(amount(40, undefined))).toBe("≥ 40");
    expect(describeCondition(ordered(undefined, "2026-01-31"))).toBe(
      "until 2026-01-31",
    );
  });

  it("joins a state's conditions under their titles", () => {
    expect(
      describeFilterState(
        { conditions: [region(["West"]), amount(40, 45)] },
        (column) => column.toUpperCase(),
      ),
    ).toBe("REGION is West; AMOUNT 40–45");
  });
});

describe("state edits", () => {
  it("replaces a column's condition in place and appends a new one", () => {
    const first = setCondition(EMPTY_TABLE_FILTER, region(["West"]));
    const replaced = setCondition(first, region(["North"]));
    expect(replaced).toEqual({ conditions: [region(["North"])] });

    const withAmount = setCondition(replaced, amount(40, 45));
    expect(withAmount).toEqual({
      conditions: [region(["North"]), amount(40, 45)],
    });
  });

  it("removes one column's condition and keeps the rest", () => {
    expect(
      removeCondition(
        { conditions: [region(["West"]), amount(40, 45)] },
        "region",
      ),
    ).toEqual({ conditions: [amount(40, 45)] });
  });
});

describe("normalization invariants", () => {
  it("is idempotent", () => {
    const condition: NumberColumnCondition = amount(40, 45);
    const once = normalizeTableFilter({ conditions: [condition] });
    expect(normalizeTableFilter(once)).toEqual(once);
  });
});
