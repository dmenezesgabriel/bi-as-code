/**
 * A connection that records each SQL statement a data-feature unit test
 * issues, and can fail on a chosen one. Shared by tests that drive
 * connection-level SQL without wasm.
 */
export class FakeSqlConnection {
  readonly queries: string[] = [];
  closed = false;
  failOn: ((sql: string) => Error | null) | null = null;

  // fallow-ignore-next-line unused-class-member -- called through the AttachConnection and ExtensionConnection structural interfaces in production modules, which fallow's class-member reference check does not follow
  async query(sql: string): Promise<void> {
    this.queries.push(sql);
    const failure = this.failOn?.(sql);
    if (failure) throw failure;
  }

  // fallow-ignore-next-line unused-class-member -- called through the connection structural interface during attach and extension-bootstrap tests
  async close(): Promise<void> {
    this.closed = true;
  }
}
