import { describe, expect, it, vi } from "vitest";
import { tableFromJSON, type RecordBatch, type Schema } from "apache-arrow";
import { runQuery } from "./run-query";

/** A promise the test settles by hand — it holds a fake call in flight. */
class HeldCall<T> {
  resolve!: (value: T) => void;
  reject!: (cause: Error) => void;
  readonly promise = new Promise<T>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });
}

/**
 * The fakes share one `calls` log, so a test can assert the order requests
 * reach the connection — after `close` the engine has freed it.
 */
class FakeReader {
  /** Set to keep every `next()` in flight until the test settles it. */
  held: HeldCall<void> | null = null;
  private served = 0;
  constructor(
    readonly schema: Schema,
    private readonly batches: RecordBatch[],
    private readonly calls: string[] = [],
  ) {}
  async next(): Promise<IteratorResult<RecordBatch>> {
    this.calls.push("reader.next");
    if (this.held) await this.held.promise;
    this.calls.push("reader.next settled");
    const batch = this.batches[this.served++];
    return batch
      ? { done: false, value: batch }
      : { done: true, value: undefined };
  }
}

class FakeStatement {
  sentParams: unknown[] | null = null;
  closed = false;
  constructor(
    private readonly reader: FakeReader,
    private readonly calls: string[] = [],
  ) {}
  async send(...params: unknown[]): Promise<FakeReader> {
    this.calls.push("statement.send");
    this.sentParams = params;
    return this.reader;
  }
  async close(): Promise<void> {
    this.calls.push("statement.close");
    this.closed = true;
  }
}

class FakeConnection {
  readonly calls: string[] = [];
  sentSql: string[] = [];
  preparedSql: string[] = [];
  closed = false;
  discarded = false;
  sendImpl: () => Promise<FakeReader> = async () => {
    throw new Error("send not stubbed");
  };
  statement = new FakeStatement(
    new FakeReader(tableFromJSON([{ ok: true }]).schema, []),
  );
  async send(sql: string): Promise<FakeReader> {
    this.calls.push("send");
    this.sentSql.push(sql);
    return this.sendImpl();
  }
  async prepare(sql: string): Promise<FakeStatement> {
    this.calls.push("prepare");
    this.preparedSql.push(sql);
    return this.statement;
  }
  async close(): Promise<void> {
    this.calls.push("close");
    this.closed = true;
  }
  async discard(): Promise<void> {
    this.calls.push("discard");
    this.discarded = true;
  }
}

class FakeDb {
  connectCalls = 0;
  constructor(readonly connection: FakeConnection) {}
  async connect(): Promise<FakeConnection> {
    this.connectCalls += 1;
    return this.connection;
  }
}

function readerOf(
  rows: Record<string, unknown>[],
  calls: string[] = [],
): FakeReader {
  const table = tableFromJSON(rows);
  return new FakeReader(table.schema, table.batches, calls);
}

/** A two-batch reader whose reads stay in flight until `held` settles. */
function heldReaderOf(calls: string[]): FakeReader {
  const batches = [
    ...tableFromJSON([{ n: 1 }]).batches,
    ...tableFromJSON([{ n: 2 }]).batches,
  ];
  const reader = new FakeReader(batches[0]!.schema, batches, calls);
  reader.held = new HeldCall<void>();
  return reader;
}

/** Lets every already-queued fake call run before the next assertion. */
function queuedCallsRun(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

/**
 * Aborts `control` once `reader`'s read is in flight, checks the connection
 * stays open while that read is pending, then lets it settle.
 */
async function abortMidRead(
  control: AbortController,
  running: Promise<unknown>,
  connection: FakeConnection,
  reader: FakeReader,
): Promise<unknown> {
  await vi.waitFor(() => expect(connection.calls).toContain("reader.next"));
  control.abort();
  await queuedCallsRun();
  expect(connection.calls).not.toContain("close");
  reader.held?.resolve(undefined);
  const settled = await running.then(
    () => "resolved",
    (cause: unknown) => cause,
  );
  await queuedCallsRun();
  return settled;
}

/**
 * Starts `runQuery` over a connection whose send hands back a reader held
 * mid-read, so a test can abort while the stream is in flight. `configure`
 * runs before the query starts — it prepares a statement, say.
 */
function startHeldRead({
  sql = "select * from flights",
  params = [] as unknown[],
  configure,
}: {
  sql?: string;
  params?: unknown[];
  configure?: (connection: FakeConnection, reader: FakeReader) => void;
} = {}) {
  const connection = new FakeConnection();
  const reader = heldReaderOf(connection.calls);
  connection.sendImpl = async () => reader;
  configure?.(connection, reader);
  const control = new AbortController();
  const running = runQuery(new FakeDb(connection), sql, params, control.signal);
  return { connection, reader, control, running };
}

describe("runQuery", () => {
  it("sends the SQL and materializes the stream into a Table", async () => {
    const connection = new FakeConnection();
    connection.sendImpl = async () =>
      readerOf([{ region: "West" }, { region: "East" }]);

    const table = await runQuery(
      new FakeDb(connection),
      "select * from orders",
    );

    expect(connection.sentSql).toEqual(["select * from orders"]);
    expect(table.numRows).toBe(2);
    expect(table.schema.fields.map((f) => f.name)).toEqual(["region"]);
    expect(connection.closed).toBe(true);
  });

  it("binds params through a prepared statement and closes it", async () => {
    const connection = new FakeConnection();
    connection.statement = new FakeStatement(readerOf([{ n: 5 }]));

    const table = await runQuery(new FakeDb(connection), "select ? as n", [
      5,
      "x",
    ]);

    expect(connection.preparedSql).toEqual(["select ? as n"]);
    expect(connection.statement.sentParams).toEqual([5, "x"]);
    expect(connection.statement.closed).toBe(true);
    expect(connection.sentSql).toEqual([]);
    expect(table.numRows).toBe(1);
  });

  describe("aborted", () => {
    it("discards the connection instead of returning it to a pool", async () => {
      const { connection, reader, control, running } = startHeldRead();

      await vi.waitFor(() => expect(connection.calls).toContain("reader.next"));
      control.abort();
      reader.held?.resolve(undefined);
      await running.catch(() => undefined);

      expect(connection.discarded).toBe(true);
      expect(connection.calls).not.toContain("close");
    });

    it("waits out a query still being sent, reads none of it, then discards the connection", async () => {
      const connection = new FakeConnection();
      const sending = new HeldCall<FakeReader>();
      connection.sendImpl = () => sending.promise;
      const control = new AbortController();

      const running = runQuery(
        new FakeDb(connection),
        "select slow()",
        [],
        control.signal,
      );
      // Let connect+send reach in-flight before aborting — an abort that
      // lands earlier has no send to wait out.
      await vi.waitFor(() => expect(connection.sentSql).toHaveLength(1));
      control.abort();
      await queuedCallsRun();
      expect(connection.calls).toEqual(["send"]);
      sending.resolve(readerOf([{ n: 1 }], connection.calls));
      const settled = await running.then(
        () => "resolved",
        (cause: Error) => cause,
      );
      await queuedCallsRun();

      expect(connection.calls).toEqual(["send", "discard"]);
      expect(settled).toBeInstanceOf(Error);
      expect((settled as Error).message).toContain("aborted");
    });

    it("discards the connection only after the read in flight settled, and reads no further", async () => {
      const { connection, reader, control, running } = startHeldRead();
      const settled = await abortMidRead(control, running, connection, reader);

      expect(settled).toBeInstanceOf(Error);
      expect(connection.calls).toEqual([
        "send",
        "reader.next",
        "reader.next settled",
        "discard",
      ]);
    });

    it("closes the prepared statement before discarding the connection, and nothing after it", async () => {
      const { connection, reader, control, running } = startHeldRead({
        sql: "select ? as n",
        params: [5],
        configure: (connection, reader) => {
          connection.statement = new FakeStatement(reader, connection.calls);
        },
      });
      await abortMidRead(control, running, connection, reader);

      expect(connection.calls).toEqual([
        "prepare",
        "statement.send",
        "reader.next",
        "reader.next settled",
        "statement.close",
        "discard",
      ]);
    });
  });

  it("maps a failed query to a DataError naming the SQL", async () => {
    const connection = new FakeConnection();
    connection.sendImpl = async () => {
      throw new Error("Parser Error: no such table");
    };

    const settled = await runQuery(
      new FakeDb(connection),
      "select * from missing",
    ).then(
      () => null,
      (cause: unknown) => cause,
    );

    expect(settled).toBeInstanceOf(Error);
    expect((settled as Error).message).toContain("Parser Error");
    expect((settled as Error).message).toContain("select * from missing");
    expect(connection.closed).toBe(true);
  });
});
