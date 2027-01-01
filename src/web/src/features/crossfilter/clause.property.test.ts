import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { identifier } from "../data/sql-identifier";
import { clauseInterval, clauseList, clauseMatch, clausePoint } from "./clause";
import { dateRangeClause } from "../widgets/inputs/resolve-date-range";

/**
 * A clause's column comes from an authored tag or a query's own header, so it
 * can hold a space, a quote, a semicolon or a keyword. The SQL the clause
 * publishes has to survive all of them: the name may appear only inside a
 * double-quoted identifier, and the clause must bind one param per `?`.
 */

const columnName = fc.oneof(
  fc
    .string({ minLength: 1 })
    .filter((name) => name.trim() !== "" && /[A-Za-z0-9]/.test(name)),
  fc.constantFrom(
    "order date",
    'say "hi"',
    "region; drop table orders",
    "ünïcode",
    "select",
    "a.b",
  ),
);

const options = { source: {} } as never;

/** Removes every `"…"` identifier, doubling included, from a SQL fragment. */
const withoutIdentifiers = (sql: string): string =>
  sql.replaceAll(/"(?:[^"]|"")*"/g, "");

/** Whether the bare SQL still mentions `name` as a word of its own. */
const mentions = (sql: string, name: string): boolean =>
  // name is regex-escaped inline before interpolation; this is a test assertion helper.
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
  new RegExp(
    `(^|[^A-Za-z0-9_])${name.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z0-9_])`,
  ).test(sql);

const clausesFor = (column: string) => [
  clausePoint(column, "West", options).predicate,
  clauseList(column, ["West", "East"], options).predicate,
  clauseInterval(column, [1, 2], options).predicate,
  clauseMatch(column, "west", options).predicate,
  dateRangeClause(column, "last 7 days", options).predicate,
];

describe("clause identifier invariants", () => {
  it("quotes the column and leaves its name out of the bare SQL", () => {
    fc.assert(
      fc.property(columnName, (column) => {
        for (const predicate of clausesFor(column)) {
          expect(predicate).not.toBeNull();
          expect(predicate!.sql).toContain(identifier(column));
          expect(mentions(withoutIdentifiers(predicate!.sql), column)).toBe(
            false,
          );
        }
      }),
    );
  });

  it("binds one param per placeholder", () => {
    fc.assert(
      fc.property(columnName, (column) => {
        for (const predicate of clausesFor(column)) {
          const placeholders =
            withoutIdentifiers(predicate!.sql).match(/\?/g)?.length ?? 0;
          expect(predicate!.params).toHaveLength(placeholders);
        }
      }),
    );
  });

  it("doubles an embedded quote rather than closing the identifier early", () => {
    expect(identifier('say "hi"')).toBe('"say ""hi"""');
    const predicate = clausePoint('say "hi"', 1, options).predicate!;
    expect(predicate.sql).toBe('"say ""hi""" = ?');
  });
});
