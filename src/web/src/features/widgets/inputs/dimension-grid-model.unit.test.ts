import { describe, expect, it } from "vitest";
import type { QueryClient } from "../../crossfilter/types";
import type { InterpolatedQuery } from "../../pages/interpolate";
import {
  clearDimensionGridValue,
  describeDimensionGrid,
  deserializeDimensionGrid,
  dimensionGridBars,
  dimensionGridClauses,
  dimensionGridColumns,
  dimensionGridQuery,
  dimensionGridValueFor,
  EMPTY_DIMENSION_GRID,
  normalizeDimensionGrid,
  serializeDimensionGrid,
  toggleDimensionGridValue,
} from "./dimension-grid-model";

const BLOCK: InterpolatedQuery = {
  sql: "select region, amount from orders",
  params: [],
  errors: [],
};

describe("dimension grid value codec", () => {
  it("writes one JSON param and deletes it when nothing is picked", () => {
    expect(serializeDimensionGrid(EMPTY_DIMENSION_GRID)).toBeUndefined();
    expect(serializeDimensionGrid({ region: ["West", "North"] })).toBe(
      '{"region":["West","North"]}',
    );
  });

  it("restores what it wrote", () => {
    const value = { region: ["West"], channel: ["Direct", "Organic"] };

    expect(deserializeDimensionGrid(serializeDimensionGrid(value)!)).toEqual(
      value,
    );
  });

  it("drops state a URL cannot have written", () => {
    expect(deserializeDimensionGrid("{not json")).toBeUndefined();
    expect(deserializeDimensionGrid("[]")).toBeUndefined();
    expect(deserializeDimensionGrid('"region"')).toBeUndefined();
    expect(deserializeDimensionGrid("null")).toBeUndefined();
    expect(deserializeDimensionGrid('{"region":[]}')).toBeUndefined();
    expect(deserializeDimensionGrid('{"region":[""]}')).toBeUndefined();
  });

  it("accepts a lone string and a number as a one-element pick", () => {
    expect(deserializeDimensionGrid('{"region":"West"}')).toEqual({
      region: ["West"],
    });
    expect(deserializeDimensionGrid('{"week":[1,2]}')).toEqual({
      week: ["1", "2"],
    });
  });

  it("drops repeated and null picks, keeping the first order", () => {
    expect(
      deserializeDimensionGrid('{"region":["West",null,"North","West"]}'),
    ).toEqual({ region: ["West", "North"] });
  });

  it("ignores a key that would reach the object's prototype", () => {
    const value = deserializeDimensionGrid('{"__proto__":["x"]}');

    expect(value).toBeUndefined();
    expect(Object.keys(value ?? {})).toEqual([]);
  });
});

describe("normalizeDimensionGrid", () => {
  it("drops a dimension the grid never detected, in the detected order", () => {
    const value = { channel: ["Direct"], region: ["West"], secret: ["x"] };

    expect(normalizeDimensionGrid(value, ["region", "channel"])).toEqual({
      region: ["West"],
      channel: ["Direct"],
    });
  });

  it("drops picks that are empty or blank", () => {
    expect(
      normalizeDimensionGrid({ region: ["", "West", "  "] }, ["region"]),
    ).toEqual({
      region: ["West"],
    });
  });

  it("keeps only the first of two equal picks", () => {
    expect(
      normalizeDimensionGrid({ region: ["West", "West"] }, ["region"]),
    ).toEqual({ region: ["West"] });
  });

  it("is empty when no dimension was detected", () => {
    expect(normalizeDimensionGrid({ region: ["West"] }, [])).toEqual(
      EMPTY_DIMENSION_GRID,
    );
  });
});

describe("dimensionGridValueFor", () => {
  it("reads one dimension's picks, and none for an unheld one", () => {
    const value = { region: ["West", "North"] };

    expect(dimensionGridValueFor(value, "region")).toEqual(["West", "North"]);
    expect(dimensionGridValueFor(value, "channel")).toEqual([]);
  });
});

describe("toggleDimensionGridValue", () => {
  it("adds a pick, then removes it, and the last removal drops the dimension", () => {
    const picked = toggleDimensionGridValue({}, "region", "West", true);
    expect(picked).toEqual({ region: ["West"] });

    const removed = toggleDimensionGridValue(picked, "region", "West", true);
    expect(removed).toEqual(EMPTY_DIMENSION_GRID);
  });

  it("keeps a single pick mode to one value, and toggling it clears", () => {
    const west = toggleDimensionGridValue({}, "region", "West", false);
    const north = toggleDimensionGridValue(west, "region", "North", false);
    expect(north).toEqual({ region: ["North"] });

    expect(toggleDimensionGridValue(north, "region", "North", false)).toEqual(
      EMPTY_DIMENSION_GRID,
    );
  });

  it("leaves the other dimensions' picks alone", () => {
    const value = { channel: ["Direct"] };

    expect(toggleDimensionGridValue(value, "region", "West", true)).toEqual({
      channel: ["Direct"],
      region: ["West"],
    });
  });
});

describe("clearDimensionGridValue", () => {
  it("drops one dimension and leaves the rest", () => {
    const value = { region: ["West"], channel: ["Direct"] };

    expect(clearDimensionGridValue(value, "region")).toEqual({
      channel: ["Direct"],
    });
    expect(clearDimensionGridValue({ region: ["West"] }, "region")).toEqual(
      EMPTY_DIMENSION_GRID,
    );
  });
});

describe("dimensionGridClauses", () => {
  const sourceFor = (dimension: string) => ({ dimension });

  it("publishes one list clause per picked dimension, values bound", () => {
    const clauses = dimensionGridClauses(
      { region: ["West", "North"], channel: [] },
      { sourceFor },
    );

    expect(clauses).toHaveLength(1);
    expect(clauses[0]?.fields).toEqual(["region"]);
    expect(clauses[0]?.meta).toEqual({ type: "list" });
    expect(clauses[0]?.predicate).toEqual({
      sql: '"region" IN (?, ?)',
      params: ["West", "North"],
    });
  });

  it("publishes nothing while no dimension is picked", () => {
    expect(dimensionGridClauses(EMPTY_DIMENSION_GRID, { sourceFor })).toEqual(
      [],
    );
  });

  it("gives each dimension its own source and its own skip set", () => {
    const client: QueryClient = {
      query: () => undefined,
      queryPending: () => {},
      queryResult: () => {},
      queryError: () => {},
    };
    const clauses = dimensionGridClauses(
      { region: ["West"], channel: ["Direct"] },
      {
        sourceFor,
        clientsFor: (dimension) =>
          dimension === "region" ? new Set([client]) : undefined,
      },
    );

    expect(clauses.map((clause) => clause.fields[0])).toEqual([
      "region",
      "channel",
    ]);
    expect(clauses[0]?.source).not.toBe(clauses[1]?.source);
    expect(clauses[0]?.clients?.has(client)).toBe(true);
    expect(clauses[1]?.clients).toBeUndefined();
  });

  it("quotes a dimension name and never splices a pick into the SQL", () => {
    const clauses = dimensionGridClauses(
      { 'a"b': ["x' or 1=1 --"] },
      { sourceFor },
    );

    expect(clauses[0]?.predicate?.sql).toBe('"a""b" IN (?)');
    expect(clauses[0]?.predicate?.params).toEqual(["x' or 1=1 --"]);
  });
});

describe("dimensionGridQuery", () => {
  it("aggregates the fence by the dimension, top ten by the default metric", () => {
    const query = dimensionGridQuery({
      block: BLOCK,
      dimension: "region",
      metric: "count(*)",
      limit: 10,
    });

    expect(query.sql).toContain('"region" as dimension_value');
    expect(query.sql).toContain("count(*) as metric_value");
    expect(query.sql).toContain(
      "row_number() over (order by count(*) desc) as rn",
    );
    expect(query.sql).toContain("from (select region, amount from orders)");
    expect(query.sql).toContain('where "region" is not null');
    expect(query.sql).toContain('group by "region"');
    expect(query.sql).toContain("where rn <= 10");
    expect(query.sql).toContain("order by metric_value desc");
    expect(query.params).toEqual([]);
  });

  it("inserts the authored metric expression as written", () => {
    const query = dimensionGridQuery({
      block: BLOCK,
      dimension: "region",
      metric: "sum(amount) filter (where amount > 0)",
      limit: 5,
    });

    expect(query.sql).toContain(
      "sum(amount) filter (where amount > 0) as metric_value",
    );
  });

  it("carries the predicate's params after the block's", () => {
    const query = dimensionGridQuery({
      block: { ...BLOCK, params: ["q"] },
      dimension: "region",
      metric: "count(*)",
      limit: 10,
      predicate: { sql: "channel = ?", params: ["Direct"] },
    });

    expect(query.sql).toContain('where "region" is not null and (channel = ?)');
    expect(query.params).toEqual(["q", "Direct"]);
  });

  it("pins a pick outside the top N in its own branch", () => {
    const query = dimensionGridQuery({
      block: BLOCK,
      dimension: "region",
      metric: "count(*)",
      limit: 3,
      selected: ["West", "North"],
    });

    expect(query.sql).toContain("union all");
    expect(query.sql).toContain("where dimension_value in (?, ?)");
    expect(query.sql).toContain("and rn > 3");
    expect(query.params).toEqual(["West", "North"]);
  });

  it("clamps a limit the page cannot mean", () => {
    const at = (limit: number) =>
      dimensionGridQuery({
        block: BLOCK,
        dimension: "region",
        metric: "count(*)",
        limit,
      });

    expect(at(0).sql).toContain("where rn <= 1");
    expect(at(2.7).sql).toContain("where rn <= 2");
    expect(at(Number.NaN).sql).toContain("where rn <= 10");
    expect(at(Number.POSITIVE_INFINITY).sql).toContain("where rn <= 10");
  });
});

describe("dimension grid columns", () => {
  const WIDE = {
    region: "West",
    channel: "Direct",
    segment: "SMB",
    tier: "Gold",
    country: "BR",
    city: "Recife",
    amount: 12,
    ordered: new Date("2026-01-05"),
    active: true,
  };

  it("takes the authored dimensions as written, in their order", () => {
    expect(dimensionGridColumns([WIDE], ["channel", "region"])).toEqual([
      "channel",
      "region",
    ]);
  });

  it("keeps an authored dimension whether or not the rows hold it", () => {
    expect(dimensionGridColumns([WIDE], ["region", "Missing"])).toEqual([
      "region",
      "Missing",
    ]);
  });

  it("drops a blank or repeated authored name", () => {
    expect(dimensionGridColumns([WIDE], ["region", "", "region"])).toEqual([
      "region",
    ]);
  });

  it("detects the text columns in result order, five at most", () => {
    expect(dimensionGridColumns([WIDE])).toEqual([
      "region",
      "channel",
      "segment",
      "tier",
      "country",
    ]);
  });

  it("falls back to detection when the authored list is empty", () => {
    expect(dimensionGridColumns([WIDE], [])).toEqual(
      dimensionGridColumns([WIDE]),
    );
  });

  it("detects nothing from no rows", () => {
    expect(dimensionGridColumns([])).toEqual([]);
  });

  it("lets a column's first non-null cell speak for the column", () => {
    expect(
      dimensionGridColumns([{ region: null, amount: 1 }, { region: "West" }]),
    ).toEqual(["region"]);
  });
});

describe("dimension grid bars", () => {
  it("scales each value to its column's top metric", () => {
    expect(
      dimensionGridBars([
        { dimension_value: "West", metric_value: 40 },
        { dimension_value: "North", metric_value: 10 },
      ]),
    ).toEqual([
      { value: "West", metric: 40, share: 1 },
      { value: "North", metric: 10, share: 0.25 },
    ]);
  });

  it("holds every bar at zero when the top is not a positive number", () => {
    expect(
      dimensionGridBars([
        { dimension_value: "West", metric_value: 0 },
        { dimension_value: "North", metric_value: -4 },
        { dimension_value: "South", metric_value: null },
      ]),
    ).toEqual([
      { value: "West", metric: 0, share: 0 },
      { value: "North", metric: -4, share: 0 },
      { value: "South", metric: 0, share: 0 },
    ]);
  });

  it("reads a non-numeric metric as nothing measured", () => {
    expect(
      dimensionGridBars([
        { dimension_value: "West", metric_value: Number.NaN },
      ]),
    ).toEqual([{ value: "West", metric: 0, share: 0 }]);
  });

  it("writes a numeric value as the text a reader picks", () => {
    expect(
      dimensionGridBars([{ dimension_value: 3, metric_value: 1 }]),
    ).toEqual([{ value: "3", metric: 1, share: 1 }]);
  });

  it("skips a row the grid cannot offer", () => {
    expect(
      dimensionGridBars([
        { dimension_value: null, metric_value: 3 },
        { dimension_value: "", metric_value: 3 },
      ]),
    ).toEqual([]);
  });

  it("returns nothing for a column that answered with no rows", () => {
    expect(dimensionGridBars([])).toEqual([]);
  });
});

describe("describeDimensionGrid", () => {
  const label = (column: string) => column.toUpperCase();

  it("names every picked dimension and its values, in the value's order", () => {
    expect(
      describeDimensionGrid(
        { region: ["West", "North"], channel: ["Direct"] },
        label,
      ),
    ).toBe("REGION is West, North; CHANNEL is Direct");
  });

  it("reads as nothing when no dimension is picked", () => {
    expect(describeDimensionGrid(undefined, label)).toBe("");
    expect(describeDimensionGrid({}, label)).toBe("");
  });

  it("skips a dimension holding no pick", () => {
    expect(describeDimensionGrid({ region: [] }, label)).toBe("");
  });
});
