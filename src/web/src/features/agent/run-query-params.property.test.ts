import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RUN_QUERY_DEFAULT_LIMIT, RUN_QUERY_MAX_LIMIT } from "@contract/agent";
import { parseRunQueryParams } from "./run-query-params";

const RUNS = { numRuns: 200 };

describe("parseRunQueryParams invariants", () => {
  it("accepts every integer limit from 1 to the maximum", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: RUN_QUERY_MAX_LIMIT }), (limit) => {
        expect(parseRunQueryParams({ sql: "select 1", limit }).limit).toBe(
          limit,
        );
      }),
      RUNS,
    );
  });

  it("uses the default limit when limit is omitted", () => {
    expect(parseRunQueryParams({ sql: "select 1" }).limit).toBe(
      RUN_QUERY_DEFAULT_LIMIT,
    );
    expect(
      parseRunQueryParams({ sql: "select 1", limit: undefined }).limit,
    ).toBe(RUN_QUERY_DEFAULT_LIMIT);
  });

  it("refuses integers outside 1..max", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -1000, max: 0 }),
          fc.integer({ min: RUN_QUERY_MAX_LIMIT + 1, max: 100_000 }),
        ),
        (limit) => {
          expect(() => parseRunQueryParams({ sql: "select 1", limit })).toThrow(
            `Invalid run_query limit ${limit}`,
          );
        },
      ),
      RUNS,
    );
  });

  it("refuses any non-integer number", () => {
    fc.assert(
      fc.property(
        fc
          .double({ min: 1, max: RUN_QUERY_MAX_LIMIT, noNaN: true })
          .filter((value) => !Number.isInteger(value)),
        (limit) => {
          expect(() => parseRunQueryParams({ sql: "select 1", limit })).toThrow(
            `Invalid run_query limit ${limit}`,
          );
        },
      ),
      RUNS,
    );
  });
});
