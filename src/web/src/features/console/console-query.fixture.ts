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
  private readonly answer: ArrowTable | Error;

  constructor(answer: ArrowTable | Error) {
    this.answer = answer;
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
