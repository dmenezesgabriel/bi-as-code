import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { toCsv } from "./table-csv";
import type { TableColumn } from "./types";

/**
 * The download is the reader's copy of the table, so the file has to hold
 * every cell it shows and a spreadsheet has to read it back into the same
 * cells. Two rules follow: no value may throw on the way out (`Invalid Date`
 * used to), and quoting must survive a comma, a quote or a line break inside
 * a cell — which is what the RFC 4180 reader below checks against `toCsv`'s
 * output.
 */

const columns: readonly TableColumn[] = [
  { id: "a", title: "A", format: String, align: "left" },
  { id: "b", title: "B", format: String, align: "left" },
];

/** A minimal RFC 4180 reader: quoted cells may hold commas, quotes, newlines. */
function parseCsv(input: string): string[][] {
  const text = input.replace(/^\ufeff/, "");
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      record.push(cell);
      cell = "";
    } else if (char === "\r" && text[index + 1] === "\n") {
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
      index += 1;
    } else {
      cell += char;
    }
  }
  record.push(cell);
  records.push(record);
  return records;
}

const cell = fc.oneof(
  fc.string(),
  fc.double({ noNaN: false, noDefaultInfinity: false }),
  fc.date(),
  fc.constant(new Date(Number.NaN)),
  fc.boolean(),
  fc.constantFrom(null, undefined),
  fc.constant({ nested: 0 }),
);

const printableCell = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.date({ noInvalidDate: true }),
);

const rowsOf = (values: readonly (readonly unknown[])[]) =>
  values.map((pair) => ({ a: pair[0], b: pair[1] }));

describe("toCsv invariants", () => {
  it("never throws for any cell value a query can return", () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(cell, { minLength: 2, maxLength: 2 }), {
          maxLength: 6,
        }),
        (values) => {
          expect(() => toCsv(rowsOf(values), columns)).not.toThrow();
        },
      ),
    );
  });

  it("writes an invalid date as an empty cell rather than throwing", () => {
    expect(toCsv([{ a: new Date(Number.NaN), b: "x" }], columns)).toBe(
      "\ufeffA,B\r\n,x",
    );
  });

  it("round-trips every printable cell through an RFC 4180 reader", () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(printableCell, { minLength: 2, maxLength: 2 }), {
          maxLength: 6,
        }),
        (values) => {
          const records = parseCsv(toCsv(rowsOf(values), columns));
          expect(records).toHaveLength(values.length + 1);
          expect(records[0]).toEqual(["A", "B"]);
          expect(records.slice(1)).toEqual(
            values.map((pair) =>
              pair.map((value) =>
                value instanceof Date ? value.toISOString() : String(value),
              ),
            ),
          );
        },
      ),
    );
  });
});
