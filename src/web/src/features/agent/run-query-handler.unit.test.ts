import { describe, expect, it } from "vitest";
import type { DuckDbService, RegisterOptions } from "../data/data-service";
import {
  arrowTableOf,
  emptyArrowTable,
  type ArrowTable,
} from "../data/table.fixture";
import { runQueryHandler } from "./run-query-handler";

/** DuckDB double whose `query` answers with canned Arrow tables. */
class TableDuckDb implements DuckDbService {
  readonly queries: string[] = [];
  private readonly tables: ArrowTable[];

  constructor(...tables: ArrowTable[]) {
    this.tables = tables;
  }

  registerTable = async (
    _name: string,
    _source: string,
    _options?: RegisterOptions,
  ): Promise<void> => {};

  query = async (sql: string): Promise<ArrowTable> => {
    this.queries.push(sql);
    const next = this.tables.shift();
    if (next === undefined) throw new Error(`no canned table for ${sql}`);
    return next;
  };

  queryRows = async (): Promise<never> => {
    throw new Error("run_query must use query(), not queryRows()");
  };
}

const ORDERS = arrowTableOf([
  { region: "North", n: 120 },
  { region: "South", n: 95 },
  { region: "West", n: 140 },
]);

const EMPTY_ORDERS = emptyArrowTable(["region"]);

describe("runQueryHandler", () => {
  it("returns columns from the Arrow schema and plain rows", async () => {
    const db = new TableDuckDb(ORDERS);
    const handler = runQueryHandler(() => db);

    const result = await handler({
      sql: "select region, count(*) as n from orders group by region order by region",
    });

    expect(result).toEqual({
      columns: ["region", "n"],
      rows: [
        { region: "North", n: 120 },
        { region: "South", n: 95 },
        { region: "West", n: 140 },
      ],
      truncated: false,
    });
  });

  it("asks DuckDB for limit + 1 rows, slices to limit and reports truncated", async () => {
    const db = new TableDuckDb(ORDERS);
    const handler = runQueryHandler(() => db);

    const result = await handler({ sql: "select * from orders", limit: 2 });

    expect(db.queries).toHaveLength(1);
    expect(db.queries[0]).toContain("limit 3");
    expect(result.rows).toEqual([
      { region: "North", n: 120 },
      { region: "South", n: 95 },
    ]);
    expect(result.truncated).toBe(true);
  });

  it("reports columns for an empty result and no truncation", async () => {
    const db = new TableDuckDb(EMPTY_ORDERS);
    const handler = runQueryHandler(() => db);

    const result = await handler({ sql: "select region from orders" });

    expect(result).toEqual({ columns: ["region"], rows: [], truncated: false });
  });

  it("defaults the limit to 100 and reports truncation", async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ n: i }));
    const db = new TableDuckDb(arrowTableOf(rows));
    const handler = runQueryHandler(() => db);

    const result = await handler({ sql: "select n from numbers" });

    expect(db.queries[0]).toContain("limit 101");
    expect(result.rows).toHaveLength(100);
    expect(result.truncated).toBe(true);
  });

  it("awaits an async service provider before querying", async () => {
    const db = new TableDuckDb(ORDERS);
    const handler = runQueryHandler(async () => db);

    await handler({ sql: "select 1 as n", limit: 3 });

    expect(db.queries).toHaveLength(1);
  });

  it.each([
    [null, /expected \{ sql: string, limit\?: number \}/],
    [{ sql: 1 }, /Invalid run_query sql 1; expected a string/],
    [{ sql: "select 1", limit: 0 }, /Invalid run_query limit 0/],
    [{ sql: "select 1", limit: 1001 }, /Invalid run_query limit 1001/],
    [{ sql: "select 1", limit: 1.5 }, /Invalid run_query limit 1\.5/],
    [{ sql: "select 1", limit: "10" }, /Invalid run_query limit "10"/],
  ])("refuses invalid params %j naming the value", async (params, message) => {
    const db = new TableDuckDb();
    const handler = runQueryHandler(() => db);

    await expect(handler(params)).rejects.toThrow(message);
    expect(db.queries).toEqual([]);
  });

  it("refuses a non-SELECT statement before touching DuckDB", async () => {
    const db = new TableDuckDb();
    const handler = runQueryHandler(() => db);

    await expect(handler({ sql: "delete from orders" })).rejects.toThrow(
      /delete from orders/,
    );
    expect(db.queries).toEqual([]);
  });
});
