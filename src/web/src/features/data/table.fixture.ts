import { Table, tableFromJSON, Utf8, vectorFromArray } from "apache-arrow";
import type { Row } from "./types";

/** An Arrow table as a `DuckDbService.query` fake returns it. */
export type ArrowTable = Table;

/**
 * Builds an Arrow table from plain rows for web-unit fakes that answer
 * `query()` instead of `queryRows()`.
 *
 * @example
 * const table = arrowTableOf([{ region: "North", n: 120 }]);
 */
export function arrowTableOf(rows: readonly Row[]): ArrowTable {
  return tableFromJSON(rows as Row[]);
}

/**
 * Builds an empty Arrow table whose schema still carries `columns`, so a
 * handler can report columns for a zero-row result.
 *
 * @example
 * emptyArrowTable(["region"]).schema.fields.map((f) => f.name); // → ["region"]
 */
export function emptyArrowTable(columns: readonly string[]): ArrowTable {
  return new Table(
    Object.fromEntries(
      columns.map((name) => [name, vectorFromArray([], new Utf8())]),
    ),
  );
}
