import { describe, expect, it } from "vitest";
import { RUN_QUERY_DEFAULT_LIMIT } from "@contract/agent";
import { arrowTableOf } from "../data/table.fixture";
import { DataError } from "../data/types";
import { CannedDuckDb, numberedRows } from "./console-query.fixture";
import { runConsoleQuery } from "./console-query";

const REGIONS = arrowTableOf([
  { region: "West", n: 140 },
  { region: "North", n: 120 },
]);

describe("runConsoleQuery", () => {
  it("returns the engine's columns and plain rows for a read-only statement", async () => {
    const db = new CannedDuckDb(REGIONS);

    const result = await runConsoleQuery("select region, n from orders", db);

    expect(result.columns).toEqual(["region", "n"]);
    expect(result.rows).toEqual([
      { region: "West", n: 140 },
      { region: "North", n: 120 },
    ]);
    expect(result.truncated).toBe(false);
    expect(db.queries).toHaveLength(1);
  });

  it("asks the engine for one row past the cap and reports the truncation", async () => {
    const db = new CannedDuckDb(
      arrowTableOf(numberedRows(RUN_QUERY_DEFAULT_LIMIT + 1)),
    );

    const result = await runConsoleQuery("select n from numbers", db);

    expect(db.queries).toEqual([
      `select * from (\nselect n from numbers\n) as __biac_limited_query limit ${RUN_QUERY_DEFAULT_LIMIT + 1}`,
    ]);
    expect(result.rows).toHaveLength(RUN_QUERY_DEFAULT_LIMIT);
    expect(result.truncated).toBe(true);
  });

  it("reports no truncation when the engine answers exactly the cap", async () => {
    const db = new CannedDuckDb(
      arrowTableOf(numberedRows(RUN_QUERY_DEFAULT_LIMIT)),
    );

    const result = await runConsoleQuery("select n from numbers", db);

    expect(result.rows).toHaveLength(RUN_QUERY_DEFAULT_LIMIT);
    expect(result.truncated).toBe(false);
  });

  it("refuses a write before any query runs, naming the statement", async () => {
    const db = new CannedDuckDb(REGIONS);

    const error = await failureOf(runConsoleQuery("delete from orders", db));

    expect(error.message).toMatch(/Refusing to run SQL/);
    expect(error.message).toContain("delete from orders");
    expect(db.queries).toEqual([]);
  });

  it("names the typed statement, not the capped subquery, when the engine fails", async () => {
    const db = new CannedDuckDb(
      new DataError({
        operation: "query",
        detail:
          "select * from (\nselect * from nowhere\n) as __biac_limited_query limit 101",
        cause: new Error(
          "Catalog Error: Table with name nowhere does not exist!",
        ),
      }),
    );

    const error = await failureOf(runConsoleQuery("select * from nowhere", db));

    expect(error).toBeInstanceOf(DataError);
    expect((error as DataError).detail).toBe("select * from nowhere");
    expect(error.message).toContain("nowhere");
    expect(error.message).not.toContain("__biac_limited_query");
  });

  it("rethrows a plain engine failure naming the statement", async () => {
    const db = new CannedDuckDb(new Error("Connection lost"));

    const error = await failureOf(runConsoleQuery("select 1 as n", db));

    expect(error).toBeInstanceOf(DataError);
    expect((error as DataError).detail).toBe("select 1 as n");
    expect(error.message).toContain("Connection lost");
  });
});

/** The error `run` rejects with, so a test can read its fields. */
async function failureOf(run: Promise<unknown>): Promise<Error> {
  try {
    await run;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the console query to fail");
}
