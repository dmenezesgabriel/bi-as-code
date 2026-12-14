import { describe, expect, it } from "vitest";
import type { InterpolatedQuery } from "../../pages/interpolate";
import type { FilterPredicate } from "../../crossfilter/types";
import {
  compareRepeatValues,
  filterIterations,
  iterationKey,
  iterationValues,
  repeatTitle,
  valuesShape,
} from "./repeat-values";

const ORDERS: InterpolatedQuery = {
  sql: "select * from orders where id > ?",
  params: [3],
  errors: [],
};

const WEST: FilterPredicate = { sql: `"region" = ?`, params: ["West"] };

describe("valuesShape", () => {
  it("selects the fence's distinct non-null column values under the predicate, binding both param lists", () => {
    expect(valuesShape("region")(ORDERS, WEST)).toEqual({
      sql: `select distinct "region" as value from (select * from orders where id > ?) where "region" is not null and ("region" = ?)`,
      params: [3, "West"],
      errors: [],
    });
  });

  it("quotes a column an author spelled with a double quote, in both its slots", () => {
    const { sql } = valuesShape('odd"name')(ORDERS, WEST);

    expect(sql).toContain(`select distinct "odd""name" as value from`);
    expect(sql).toContain(`where "odd""name" is not null`);
  });

  it("leaves ordering to the one comparator both lanes share", () => {
    expect(valuesShape("region")(ORDERS, WEST).sql).not.toContain("order by");
  });
});

describe("iterationValues", () => {
  it("drops nullish cells, dedupes and orders numbers of any digit count", () => {
    expect(
      iterationValues([
        "Week 10",
        "Week 9",
        "Week 10",
        null,
        undefined,
        "Week 1",
      ]),
    ).toEqual(["Week 1", "Week 9", "Week 10"]);
  });

  it("keeps the cell's own type, so an iteration seeds a typed filter clause", () => {
    expect(iterationValues([2, 1, 2])).toEqual([1, 2]);

    const [day] = iterationValues([new Date("2024-03-05T00:00:00Z")]);

    expect(day).toBeInstanceOf(Date);
  });

  it("keeps two instants that print the same, ordered by the instant", () => {
    const early = new Date("2024-03-05T10:00:00.001Z");
    const late = new Date("2024-03-05T10:00:00.500Z");

    expect(String(early)).toBe(String(late));
    expect(iterationValues([late, early, late])).toEqual([early, late]);
  });

  it("keeps a number and the text spelling it as two values", () => {
    expect(iterationValues(["1", 1])).toHaveLength(2);
  });

  it("yields nothing when no row holds the column", () => {
    expect(iterationValues([])).toEqual([]);
    expect(iterationValues([null, undefined])).toEqual([]);
  });
});

describe("filterIterations", () => {
  it("reads a lone pick as one iteration", () => {
    expect(filterIterations("Direct")).toEqual(["Direct"]);
  });

  it("reads every value of a list pick, in the one comparator's order", () => {
    expect(filterIterations(["Partner", "Direct"])).toEqual([
      "Direct",
      "Partner",
    ]);
  });

  it("keeps a pick's own type, so an iteration seeds a typed clause", () => {
    expect(filterIterations(0)).toEqual([0]);
    expect(filterIterations([2, 1])).toEqual([1, 2]);
  });

  it("yields nothing for every state a cleared filter writes", () => {
    for (const cleared of [undefined, null, "", [], false]) {
      expect(filterIterations(cleared)).toEqual([]);
    }
  });

  it("yields one iteration per distinct pick", () => {
    expect(filterIterations(["Direct", "Direct"])).toEqual(["Direct"]);
  });
});

describe("iterationKey", () => {
  it("tells values apart whose display forms collide", () => {
    const early = new Date("2024-03-05T10:00:00.001Z");
    const late = new Date("2024-03-05T10:00:00.500Z");

    expect(String(early)).toBe(String(late));
    expect(iterationKey(early)).not.toBe(iterationKey(late));
    expect(iterationKey("1")).not.toBe(iterationKey(1));
  });

  it("is stable for the same value", () => {
    expect(iterationKey(3)).toBe(iterationKey(3));
    expect(iterationKey(null)).toBe(iterationKey(null));
  });
});

describe("compareRepeatValues", () => {
  it("breaks a numeric-collation tie by code unit, so the order is total", () => {
    expect(compareRepeatValues("1", "01")).not.toBe(0);
    expect(compareRepeatValues("01", "1")).toBe(
      -compareRepeatValues("1", "01"),
    );
  });

  it("orders two numbers by their value, not their text", () => {
    expect(compareRepeatValues(9, 10)).toBeLessThan(0);
    expect(compareRepeatValues(10, 9)).toBeGreaterThan(0);
  });
});

describe("repeatTitle", () => {
  it("writes the value's display form where the token sits", () => {
    expect(repeatTitle("Region: {value}", "West")).toBe("Region: West");
  });

  it("leaves a template with no token as the author wrote it", () => {
    expect(repeatTitle("By region", "West")).toBe("By region");
  });

  it("writes every token's value", () => {
    expect(repeatTitle("{value} — {value}", "West")).toBe("West — West");
  });

  it("writes a value carrying a replacement pattern verbatim", () => {
    expect(repeatTitle("{value}", "A$&B")).toBe("A$&B");
  });

  it("formats a list value as the filter's own display form", () => {
    expect(repeatTitle("{value}", ["Direct", "Partner"])).toBe(
      "Direct, Partner",
    );
  });
});
