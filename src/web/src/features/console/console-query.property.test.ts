import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RUN_QUERY_DEFAULT_LIMIT } from "@contract/agent";
import { arrowTableOf, emptyArrowTable } from "../data/table.fixture";
import { CannedDuckDb, numberedRows } from "./console-query.fixture";
import { runConsoleQuery } from "./console-query";

const RUNS = { numRuns: 200 };

/** The shape every capped query has, whatever the statement inside it. */
const CAPPED_QUERY =
  /^select \* from \(\n[\s\S]*\n\) as __biac_limited_query limit \d+$/;

/** Statements a reader could type: arbitrary text, SELECTs and writes. */
const STATEMENTS = fc.oneof(
  fc.string(),
  fc.string().map((text) => `select ${text}`),
  fc.constantFrom(
    "",
    "   ",
    "select 1 as n",
    "select 1 as n;",
    "with x as (select 1 as n) select * from x",
    "select * from nowhere",
    "delete from orders",
    "select 1; drop table orders",
  ),
);

describe("runConsoleQuery invariants", () => {
  it("runs at most one capped query per statement, or refuses before one runs", async () => {
    await fc.assert(
      fc.asyncProperty(STATEMENTS, async (statement) => {
        const db = new CannedDuckDb(emptyArrowTable(["n"]));

        const outcome = await outcomeOf(statement, db);

        expect(db.queries.length).toBeLessThanOrEqual(1);
        if (db.queries.length === 0) {
          expect(outcome).toMatch(/Refusing to run SQL/);
          return;
        }
        expect(outcome).toBeNull();
        expect(db.queries[0]).toMatch(CAPPED_QUERY);
        expect(db.queries[0]).toContain(`limit ${RUN_QUERY_DEFAULT_LIMIT + 1}`);
      }),
      RUNS,
    );
  });

  it("caps the rows at the console's limit and truncates exactly past it", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 200 }), async (count) => {
        const db = new CannedDuckDb(arrowTableOf(numberedRows(count)));

        const result = await runConsoleQuery("select n from numbers", db);

        expect(result.rows).toHaveLength(
          Math.min(count, RUN_QUERY_DEFAULT_LIMIT),
        );
        expect(result.truncated).toBe(count > RUN_QUERY_DEFAULT_LIMIT);
      }),
      RUNS,
    );
  });
});

/** The error message `statement` fails with, or `null` when it resolved. */
async function outcomeOf(
  statement: string,
  db: CannedDuckDb,
): Promise<string | null> {
  try {
    await runConsoleQuery(statement, db);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
