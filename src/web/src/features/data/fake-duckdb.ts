import type { DuckDbService, RegisterOptions } from "./data-service";
import { DataError, type Row } from "./types";

/**
 * Recording `DuckDb` double for web-unit tests — captures registrations and
 * issued queries so callers assert what the service would have run; `rows`
 * is the canned result, `registerCause`/`failWhen` inject failures. `query`
 * rejects because consumers under test go through `queryRows`.
 */
export class FakeDuckDb implements DuckDbService {
  /** Tables this fake was asked to materialize, in call order. */
  readonly registered: { name: string; source: string }[] = [];
  /** Re-reads asked for by a dev data update — the refresh half of the port. */
  readonly refreshed: { name: string; source: string }[] = [];
  readonly queries: { sql: string; params: readonly unknown[] }[] = [];
  rows: Row[] = [{ n: 1 }];
  registerCause: Error | null = null;
  failWhen: ((sql: string) => string | null) | null = null;
  /**
   * Per-query row override — widgets binding two names seed each by sql;
   * `params` lets a fake answer wrapped queries by their bound values (a
   * crossfilter clause's sql is identical across values).
   */
  rowsWhen: ((sql: string, params: readonly unknown[]) => Row[] | null) | null =
    null;
  /**
   * Per-query hold — a promise returned here delivers that query's rows only
   * when the test resolves it, so a caller's cancel-on-change path can be
   * observed (keyed on params too: a wrapped query's sql is identical across
   * filter values).
   */
  holdWhen:
    | ((sql: string, params: readonly unknown[]) => Promise<Row[]> | null)
    | null = null;

  /** A fake whose queries all return `rows`. */
  static withRows(rows: Row[]): FakeDuckDb {
    const db = new FakeDuckDb();
    db.rows = rows;
    return db;
  }

  /**
   * A fake whose queries return `rows` unless `when` supplies that query's
   * own rows — the filtered-widget stories' shape: the wrapped query
   * (`… where region = ?`) returns the filtered rows, the plain one the full
   * set. `when` reads the bound params too, since a wrapped sql is identical
   * across filter values.
   *
   * @example
   * FakeDuckDb.withRowsWhen(ALL, (sql, params) =>
   *   sql.includes('where "region" = ?')
   *     ? ALL.filter((row) => row.region === params[0])
   *     : null);
   */
  static withRowsWhen(
    rows: Row[],
    when: (sql: string, params: readonly unknown[]) => Row[] | null,
  ): FakeDuckDb {
    const db = new FakeDuckDb();
    db.rows = rows;
    db.rowsWhen = when;
    return db;
  }

  /** A fake whose queries never resolve — for the loading state. */
  static pending(): FakeDuckDb {
    const db = new FakeDuckDb();
    db.queryRows = () => new Promise<Row[]>(() => {});
    return db;
  }

  /** A fake whose queries all fail with `message` — for the error state. */
  static failing(message: string): FakeDuckDb {
    const db = new FakeDuckDb();
    db.failWhen = () => message;
    return db;
  }

  registerTable: DuckDbService["registerTable"] = async (
    name,
    source,
    options?: RegisterOptions,
  ) => {
    const entry = { name, source };
    if (options?.refresh) this.refreshed.push(entry);
    else this.registered.push(entry);
    if (this.registerCause) {
      throw new DataError({
        operation: "registerTable",
        detail: `${name} ← ${source}`,
        cause: this.registerCause,
      });
    }
  };

  query: DuckDbService["query"] = async () => {
    throw new Error("FakeDuckDb.query is not implemented");
  };

  queryRows: DuckDbService["queryRows"] = async (sql, params = []) => {
    this.queries.push({ sql, params });
    const failure = this.failWhen?.(sql);
    if (failure) {
      throw new DataError({
        operation: "query",
        detail: sql,
        cause: new Error(failure),
      });
    }
    const held = this.holdWhen?.(sql, params);
    return held ?? this.rowsWhen?.(sql, params) ?? this.rows;
  };
}
