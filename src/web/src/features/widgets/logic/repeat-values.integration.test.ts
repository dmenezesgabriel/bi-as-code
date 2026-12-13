import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NodeDuckDb } from "../../data/node-duckdb.fixture";
import type { InterpolatedQuery } from "../../pages/interpolate";
import type { FilterPredicate } from "../../crossfilter/types";
import { iterationValues, valuesShape } from "./repeat-values";

/**
 * The values query is authored SQL, and a string assertion cannot prove
 * DuckDB parses it, so this suite runs the shape against the real engine
 * and holds it to the rule the unfiltered lane applies in JavaScript.
 */

const REGION_ROWS: InterpolatedQuery = {
  sql: `select * from (values ('West', 1), ('West', 2), ('North', 1), (NULL, 2)) t(region, week)`,
  params: [],
  errors: [],
};

const WEEK_ROWS: InterpolatedQuery = {
  sql: `select * from (values ('Week 10'), ('Week 9'), ('Week 10'), (NULL)) t(week)`,
  params: [],
  errors: [],
};

const EVERYTHING: FilterPredicate = { sql: "(true)", params: [] };

let db: NodeDuckDb;

beforeAll(async () => {
  db = await NodeDuckDb.open();
}, 30_000);

afterAll(() => db.close());

/** The values the filtered lane's shaped query returns for `fence`. */
function queryValues(
  fence: InterpolatedQuery,
  column: string,
  predicate: FilterPredicate,
): unknown[] {
  const query = valuesShape(column)(fence, predicate);
  return db.rows(query.sql, [...query.params]).map((row) => row.value);
}

describe("the values query on the real engine", () => {
  it("returns one row per distinct non-null value under the bound predicate", () => {
    expect(
      queryValues(REGION_ROWS, "region", {
        sql: `("region" = ?)`,
        params: ["West"],
      }),
    ).toEqual(["West"]);
  });

  it("agrees with the distinct rule the unfiltered lane applies to the same rows", () => {
    const registry = db.rows(WEEK_ROWS.sql);

    expect(iterationValues(queryValues(WEEK_ROWS, "week", EVERYTHING))).toEqual(
      iterationValues(registry.map((row) => row.week)),
    );
    expect(iterationValues(queryValues(WEEK_ROWS, "week", EVERYTHING))).toEqual(
      ["Week 9", "Week 10"],
    );
  });

  it("parses for a column an author spelled with a space and a quote", () => {
    const fence: InterpolatedQuery = {
      sql: `select * from (values ('a"b'), ('a"b')) t("odd""name")`,
      params: [],
      errors: [],
    };

    expect(queryValues(fence, 'odd"name', EVERYTHING)).toEqual(['a"b']);
  });
});
