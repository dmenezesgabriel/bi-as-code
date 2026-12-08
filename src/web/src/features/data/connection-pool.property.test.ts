import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { connectionPool } from "./connection-pool";
import type { QueryConnection } from "./run-query";

/**
 * The pool is what keeps a page's charts inside duckdb-wasm's one-stream-per-
 * connection budget: four may run at once, the rest wait their turn. So no
 * burst may open more than the size, no two borrowers may hold the same
 * connection, a released connection serves the next waiter instead of being
 * reopened, and once the pool is closed a borrow is refused rather than
 * hanging on a waiter nothing will release.
 */

class FakeConnection implements QueryConnection {
  closed = false;
  constructor(readonly id: number) {}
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
    this.closed = true;
  }
}

/** A source that hands out numbered connections and measures concurrency. */
function fakeSource() {
  const state = { opened: 0, live: 0, peak: 0 };
  return {
    state,
    connect: async () => {
      state.opened += 1;
      state.live += 1;
      state.peak = Math.max(state.peak, state.live);
      return new FakeConnection(state.opened);
    },
  };
}

describe("connectionPool invariants", () => {
  it("never opens more than its size", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 4 }),
        async (size, borrows) => {
          const source = fakeSource();
          const pool = connectionPool(source, size);
          // Borrows beyond the size would wait for a release that never
          // comes in this property; the waiter path is its own test below.
          const leases = await Promise.all(
            Array.from({ length: Math.min(borrows, size) }, () =>
              pool.connect(),
            ),
          );
          expect(source.state.opened).toBeLessThanOrEqual(size);
          expect(new Set(leases).size).toBe(leases.length);
          await Promise.all(leases.map((lease) => lease.close()));
          await pool.closeAll();
        },
      ),
      { numRuns: 20 },
    );
  });

  it("serves a waiter the connection a borrower releases", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 4 }), async (size) => {
        const source = fakeSource();
        const pool = connectionPool(source, size);
        const held = await Promise.all(
          Array.from({ length: size }, () => pool.connect()),
        );
        const waiting = pool.connect();
        await held[0]!.close();
        expect(await waiting).toBeDefined();
        expect(source.state.opened).toBe(size);
        await pool.closeAll();
      }),
      { numRuns: 10 },
    );
  });

  it("answers no borrow after closeAll, rather than hanging", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 2);
    await pool.closeAll();

    await expect(pool.connect()).rejects.toThrow("closed");
  });

  it("never hands out a connection it discarded", async () => {
    const source = fakeSource();
    const pool = connectionPool(source, 1);
    const first = await pool.connect();
    await first.discard?.();
    const second = await pool.connect();

    expect(second).not.toBe(first);
    await pool.closeAll();
  });
});
