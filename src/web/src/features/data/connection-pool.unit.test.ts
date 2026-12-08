import { describe, expect, it } from "vitest";
import { connectionPool } from "./connection-pool";
import { FakePoolConnection } from "./fake-pool-connection";

/** A source handing out fakes and remembering how many it opened. */
function fakeSource() {
  const opened: FakePoolConnection[] = [];
  return {
    opened,
    connect: async () => {
      const connection = new FakePoolConnection();
      opened.push(connection);
      return connection;
    },
  };
}

describe("connectionPool", () => {
  it("opens one connection per borrow until the cap, then waits for a release", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 2);

    const first = await pool.connect();
    const second = await pool.connect();
    expect(source.opened).toHaveLength(2);

    let thirdLeased = false;
    const third = pool.connect().then((connection) => {
      thirdLeased = true;
      return connection;
    });
    await Promise.resolve();
    expect(thirdLeased).toBe(false);

    await first.close();
    const borrowed = await third;
    expect(source.opened).toHaveLength(2);
    expect(borrowed).toBeDefined();

    await second.close();
    await borrowed.close();
    await pool.closeAll();
  });

  it("reuses a released connection instead of opening another", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 2);

    const first = await pool.connect();
    await first.close();
    await pool.connect();

    expect(source.opened).toHaveLength(1);
    await pool.closeAll();
  });

  it("discards a connection instead of pooling it, and frees its slot", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 1);

    const borrowed = await pool.connect();
    await borrowed.discard!();
    const replacement = await pool.connect();

    expect(source.opened[0]?.closed).toBe(true);
    expect(source.opened).toHaveLength(2);
    expect(replacement).toBeDefined();
    await pool.closeAll();
  });

  it("hands a queued borrow a replacement when a connection is discarded", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 1);

    const held = await pool.connect();
    const queued = pool.connect();
    await held.discard!();
    const replacement = await queued;

    expect(source.opened).toHaveLength(2);
    expect(replacement).toBeDefined();
    await pool.closeAll();
  });

  it("closes idle connections on closeAll and rejects a waiting borrow", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 1);
    const held = await pool.connect();
    const waiting = pool.connect();

    await pool.closeAll();

    await expect(waiting).rejects.toThrow("connection pool closed");
    expect(source.opened).toHaveLength(1);
    await held.close();
    expect(source.opened[0]?.closed).toBe(true);
  });
});
