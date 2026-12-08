import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NodeDuckDb } from "../data/node-duckdb.fixture";
import { clauseInterval, clauseList, clauseMatch, clausePoint } from "./clause";
import type { FilterPredicate } from "./types";

/**
 * A column name is authored text, so it can hold a space or a quote. The
 * clause's SQL is only correct if DuckDB parses it, which a string assertion
 * cannot prove — this suite runs the published fragment against a real engine
 * over a table whose column is spelled `order date`.
 */

const ROWS = [
  { "order date": "2026-01-01", amount: 10, note: "west wind" },
  { "order date": "2026-01-02", amount: 20, note: "east wind" },
  { "order date": "2026-01-03", amount: 30, note: "west gale" },
] as const;

let db: NodeDuckDb;

beforeAll(async () => {
  db = await NodeDuckDb.open();
  db.rows(
    'create table orders ("order date" varchar, amount integer, note varchar)',
  );
  for (const row of ROWS) {
    db.rows(
      `insert into orders values ('${row["order date"]}', ${row.amount}, '${row.note}')`,
    );
  }
}, 30_000);

afterAll(() => db.close());

const countWith = (predicate: FilterPredicate | null): number => {
  if (predicate === null) return db.rows("select * from orders").length;
  const rows = db.rows(
    `select * from orders where ${predicate.sql}`,
    predicate.params,
  );
  return rows.length;
};

describe("clause SQL parses for a column with a space", () => {
  it("filters a point clause", () => {
    const predicate = clausePoint("order date", "2026-01-02", {
      source: {} as never,
    }).predicate;
    expect(countWith(predicate)).toBe(1);
  });

  it("filters an IN list", () => {
    const predicate = clauseList("order date", ["2026-01-01", "2026-01-03"], {
      source: {} as never,
    }).predicate;
    expect(countWith(predicate)).toBe(2);
  });

  it("filters an interval", () => {
    const predicate = clauseInterval("amount", [20, 30], {
      source: {} as never,
    }).predicate;
    expect(countWith(predicate)).toBe(2);
  });

  it("filters a case-insensitive match", () => {
    const predicate = clauseMatch("note", "wind", {
      source: {} as never,
    }).predicate;
    expect(countWith(predicate)).toBe(2);
  });
});
