import type { QueryConnection } from "./run-query";

/**
 * A pool connection that records what the pool did to it and never queries —
 * the borrow lifecycle is the subject, not the SQL. `discarded` distinguishes
 * a broken connection thrown away from one returned to the pool.
 *
 * @example
 * const source = { connect: async () => new FakePoolConnection() };
 */
export class FakePoolConnection implements QueryConnection {
  closed = false;
  discarded = false;
  async send(): Promise<never> {
    throw new Error("not queried here");
  }
  async prepare(): Promise<never> {
    throw new Error("not queried here");
  }
  async close(): Promise<void> {
    this.closed = true;
  }
  async discard(): Promise<void> {
    this.discarded = true;
    this.closed = true;
  }
}
