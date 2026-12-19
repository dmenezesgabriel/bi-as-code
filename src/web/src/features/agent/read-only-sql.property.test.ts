import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { singleReadOnlyStatement } from "./read-only-sql";

const RUNS = { numRuns: 200 };

function quoteSqlString(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

describe("singleReadOnlyStatement invariants", () => {
  it("accepts a SELECT whose string literal holds arbitrary text", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const sql = `select ${quoteSqlString(text)} as s`;
        expect(singleReadOnlyStatement(sql)).toBe(sql);
      }),
      RUNS,
    );
  });

  it("accepts a SELECT followed only by trailing semicolons and whitespace", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 0, max: 5 }),
        fc.constantFrom("", " ", "\n", "\t"),
        (n, semicolons, gap) => {
          const sql = `select ${n} as n${";".repeat(semicolons)}${gap}`;
          expect(() => singleReadOnlyStatement(sql)).not.toThrow();
        },
      ),
      RUNS,
    );
  });

  it("refuses two SELECT statements separated by a semicolon", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 0, max: 10_000 }),
        (a, b) => {
          const sql = `select ${a} as a; select ${b} as b`;
          expect(() => singleReadOnlyStatement(sql)).toThrow(
            "more than one statement",
          );
        },
      ),
      RUNS,
    );
  });

  it("refuses any statement whose first keyword is not SELECT or WITH", () => {
    const writeKeyword = fc.constantFrom(
      "delete",
      "insert",
      "update",
      "drop",
      "create",
      "pragma",
      "explain",
    );
    fc.assert(
      fc.property(writeKeyword, fc.string(), (keyword, rest) => {
        const sql = `${keyword} ${rest}`;
        expect(() => singleReadOnlyStatement(sql)).toThrow(
          "expected a single read-only SELECT or WITH statement",
        );
      }),
      RUNS,
    );
  });
});
