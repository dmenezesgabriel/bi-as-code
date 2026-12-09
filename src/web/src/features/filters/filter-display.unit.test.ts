import { describe, expect, it } from "vitest";
import {
  clauseInterval,
  clauseList,
  clauseMatch,
  clauseNone,
  clausePoint,
} from "../crossfilter/clause";
import type { QueryClient } from "../crossfilter/types";
import { describeClause, formatFilterValue } from "./filter-display";

const OPTIONS = { source: {}, clients: new Set<QueryClient>() };

describe("formatFilterValue", () => {
  it("reads a cleared value as nothing", () => {
    expect(formatFilterValue(undefined)).toBe("");
    expect(formatFilterValue(null)).toBe("");
    expect(formatFilterValue("")).toBe("");
  });

  it("reads a list as its members in order, separated by commas", () => {
    expect(formatFilterValue(["Direct", "Marketplace"])).toBe(
      "Direct, Marketplace",
    );
    expect(formatFilterValue([1, 2, 3])).toBe("1, 2, 3");
  });

  it("reads a boolean as the switch's own face", () => {
    expect(formatFilterValue(true)).toBe("On");
    expect(formatFilterValue(false)).toBe("Off");
  });

  it("reads a date as the local day the reader picked", () => {
    expect(formatFilterValue(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("reads every other value as its string form", () => {
    expect(formatFilterValue("West")).toBe("West");
    expect(formatFilterValue(0)).toBe("0");
    expect(formatFilterValue(42.5)).toBe("42.5");
  });
});

describe("describeClause", () => {
  it("names a point as field = value", () => {
    expect(describeClause(clausePoint("region", "West", OPTIONS))).toBe(
      "region = West",
    );
  });

  it("names a list as field in (values)", () => {
    expect(
      describeClause(clauseList("region", ["South", "West"], OPTIONS)),
    ).toBe("region in (South, West)");
  });

  it("names a closed interval with both bounds", () => {
    expect(describeClause(clauseInterval("amount", [38, 39.6], OPTIONS))).toBe(
      "amount 38–39.6",
    );
  });

  it("names an open interval with the one bound it holds", () => {
    expect(
      describeClause(clauseInterval("amount", [38, undefined], OPTIONS)),
    ).toBe("amount ≥ 38");
    expect(
      describeClause(clauseInterval("amount", [undefined, 40], OPTIONS)),
    ).toBe("amount ≤ 40");
  });

  it("names a time interval on the local day", () => {
    const clause = clauseInterval(
      "ordered",
      [new Date(2026, 0, 1), new Date(2026, 0, 31)],
      OPTIONS,
    );
    expect(describeClause(clause)).toBe("ordered 2026-01-01–2026-01-31");
  });

  it("names a text match as field matches value", () => {
    expect(describeClause(clauseMatch("q", "west", OPTIONS))).toBe(
      'q matches "west"',
    );
  });

  it("names nothing for a clause that filters nothing", () => {
    expect(describeClause(clauseNone(OPTIONS.source))).toBe("");
    expect(describeClause(clausePoint("region", null, OPTIONS))).toBe("");
    expect(describeClause(clauseList("region", [], OPTIONS))).toBe("");
  });
});
