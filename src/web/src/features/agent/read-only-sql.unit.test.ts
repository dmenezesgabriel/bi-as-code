import { describe, expect, it } from "vitest";
import { singleReadOnlyStatement } from "./read-only-sql";

describe("singleReadOnlyStatement", () => {
  it("accepts SELECT and WITH queries, trimming trailing semicolons", () => {
    expect(singleReadOnlyStatement("  select 1  ")).toBe("select 1");
    expect(singleReadOnlyStatement("SELECT 1;")).toBe("SELECT 1");
    expect(
      singleReadOnlyStatement("with x as (select 1) select * from x;"),
    ).toBe("with x as (select 1) select * from x");
  });

  it("accepts a leading comment before the statement keyword", () => {
    expect(singleReadOnlyStatement("-- note\nselect 1")).toBe(
      "-- note\nselect 1",
    );
    expect(singleReadOnlyStatement("/* note */ select 1")).toBe(
      "/* note */ select 1",
    );
  });

  it.each([
    ["empty", ""],
    ["whitespace only", "   \n\t "],
    ["comment only", "-- no query"],
  ])("refuses %s SQL naming the offending value", (_label, sql) => {
    expect(() => singleReadOnlyStatement(sql)).toThrow(
      `expected a single read-only SELECT or WITH statement, got ${JSON.stringify(sql)}`,
    );
  });

  it.each([
    "delete from orders",
    "insert into orders values (1)",
    "update orders set amount = 0",
    "drop table orders",
    "pragma version",
    "explain select 1",
    "(select 1)",
  ])(
    "refuses a non-SELECT/WITH statement %j naming the offending SQL",
    (sql) => {
      expect(() => singleReadOnlyStatement(sql)).toThrow(
        `expected a single read-only SELECT or WITH statement, got ${JSON.stringify(sql)}`,
      );
    },
  );

  it.each([
    "select 1; select 2",
    "select 1; delete from orders",
    "select 1;\nselect 2;",
  ])("refuses multiple statements %j naming the offending SQL", (sql) => {
    expect(() => singleReadOnlyStatement(sql)).toThrow(
      `expected a single read-only SELECT or WITH statement, got more than one statement in ${JSON.stringify(sql)}`,
    );
  });

  it("allows trailing semicolons and comments after a single statement", () => {
    expect(singleReadOnlyStatement("select 1; -- done")).toBe("select 1");
    expect(singleReadOnlyStatement("select 1 ; ;")).toBe("select 1");
    expect(singleReadOnlyStatement("select 1; /* done */")).toBe("select 1");
  });

  it.each([
    ["single-quoted string", "select 'a;b' as s;"],
    ["doubled quote inside string", "select 'it''s; fine' as s;"],
    ["double-quoted identifier", 'select "a;b" from t;'],
    ["dollar-quoted string", "select $$a;b$$ as s;"],
    ["line comment", "select 1 -- ; drop table orders\n"],
    ["block comment", "select /* ; drop */ 1"],
  ])("ignores a semicolon inside a %s", (_label, sql) => {
    expect(() => singleReadOnlyStatement(sql)).not.toThrow();
  });

  it("refuses a WITH query whose main statement writes", () => {
    const sql = "with x as (select 1) delete from orders";
    expect(() => singleReadOnlyStatement(sql)).toThrow(
      `expected a single read-only SELECT or WITH statement, got ${JSON.stringify(sql)}`,
    );
  });
});
