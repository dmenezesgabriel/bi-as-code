/**
 * One query-result row: column name → value. Arrow `Table` rows stay
 * proxied views over record batches; `toRows` copies them into plain
 * objects so widgets never touch Arrow.
 */
export type Row = Record<string, unknown>;

/**
 * Every failure leaving the data feature. `operation` names the port
 * method that failed; `detail` carries the offending input (the SQL text,
 * the `name ← source` pair, …) so an inline error can say what broke.
 */
export class DataError extends Error {
  readonly operation: "instantiate" | "registerTable" | "attach" | "query";
  readonly detail: string;
  readonly cause: unknown;

  constructor(failure: {
    operation: DataError["operation"];
    detail: string;
    cause: unknown;
  }) {
    super(
      `${failure.operation} failed (${failure.detail}): ${String(failure.cause)}`,
    );
    this.name = "DataError";
    this.operation = failure.operation;
    this.detail = failure.detail;
    this.cause = failure.cause;
  }
}
