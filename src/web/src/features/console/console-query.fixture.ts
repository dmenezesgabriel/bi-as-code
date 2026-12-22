import type { DuckDbService } from "../data/data-service";
import type { ArrowTable } from "../data/table.fixture";

/**
 * DuckDB double answering every query with one canned Arrow table or error,
 * recording the SQL it was asked to run so a test can assert the console ran
 * one capped query and no more.
 *
 * @example
 * const db = new CannedDuckDb(arrowTableOf([{ n: 1 }]));
 * await runConsoleQuery("select 1 as n", db);
 * db.queries; // → ["select * from (\nselect 1 as n\n) as __biac_limited_query limit 101"]
 */
export class CannedDuckDb implements DuckDbService {
  readonly queries: string[] = [];
  private answer: ArrowTable | Error;

  constructor(answer: ArrowTable | Error) {
    this.answer = answer;
  }

  /**
   * Changes what the next query answers, so one mount can see two runs with
   * different outcomes — the console recovering from a failure, or losing its
   * rows to one.
   *
   * @example
   * const db = new CannedDuckDb(arrowTableOf([{ n: 1 }]));
   * db.answerWith(new Error("Catalog Error"));
   * await db.query("select 1"); // → rejects
   */
  // fallow-ignore-next-line unused-class-member -- called from the console page's unit tests, whose `*.unit.test.tsx` files fallow's reference check does not count
  answerWith(answer: ArrowTable | Error): void {
    this.answer = answer;
  }

  /**
   * A double that records the SQL it was asked to run and never answers — the
   * console's running state, where the engine has not settled yet. The
   * recorded statement is what proves one Run reached the engine and a second
   * press did not.
   *
   * @example
   * const db = CannedDuckDb.pending();
   * // db.query("select 1") never settles; db.queries → ["select 1"]
   */
  static pending(): CannedDuckDb {
    const db = new CannedDuckDb(new Error("a pending double never answers"));
    db.query = async (sql) => {
      db.queries.push(sql);
      return new Promise<ArrowTable>(() => {});
    };
    return db;
  }

  registerTable = async (): Promise<void> => {};

  query = async (sql: string): Promise<ArrowTable> => {
    this.queries.push(sql);
    if (this.answer instanceof Error) throw this.answer;
    return this.answer;
  };

  queryRows = async (): Promise<never> => {
    throw new Error("the console runs through query(), never queryRows()");
  };
}

/** `count` rows of `{ n: index }`, so a row-count failure reads plainly. */
export function numberedRows(count: number): Record<string, number>[] {
  return Array.from({ length: count }, (_, index) => ({ n: index }));
}
