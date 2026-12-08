import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { AsyncDispatch } from "./async-dispatch";

/**
 * The dispatch is what keeps a drag from queueing one re-query per pointer
 * move: at most one delivery is in flight, later emits collapse to the latest
 * (or to the latest per source under a `keep`), and a delivery that rejects
 * must not leave the dispatcher permanently pending — the next emit has to
 * deliver again.
 */

interface Value {
  readonly source: string;
  readonly n: number;
}

/** A deliverable that records calls and settles only when told to. */
class ControlledDeliveries {
  readonly calls: Value[] = [];
  readonly #settle: (() => void)[] = [];
  readonly #fail: ((error: Error) => void)[] = [];

  deliver = (value: Value): Promise<void> => {
    this.calls.push(value);
    return new Promise<void>((resolve, reject) => {
      this.#settle.push(resolve);
      this.#fail.push(reject);
    });
  };

  settle(): void {
    this.#settle.shift()?.();
  }

  fail(error: Error): void {
    this.#fail.shift()?.(error);
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AsyncDispatch invariants", () => {
  it("keeps at most one delivery in flight and collapses the queue to the latest", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 1, max: 99 }), {
          minLength: 1,
          maxLength: 5,
        }),
        async (numbers) => {
          const deliveries = new ControlledDeliveries();
          const dispatch = new AsyncDispatch(deliveries.deliver);
          numbers.forEach((_, index) =>
            dispatch.emit({ source: "a", n: index }),
          );

          expect(deliveries.calls).toHaveLength(1);
          await flush();
          expect(deliveries.calls).toHaveLength(1);

          deliveries.settle();
          await flush();
          // A lone emit has nothing queued behind it; a burst collapses
          // every emit but the first into the last.
          const expected = numbers.length === 1 ? [0] : [0, numbers.length - 1];
          expect(deliveries.calls.map((call) => call.n)).toEqual(expected);
          deliveries.settle();
          await flush();
          expect(deliveries.calls).toHaveLength(expected.length);
        },
      ),
      { numRuns: 20 },
    );
  });

  it("keeps the latest per source when a keep filter is given", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom("a", "b", "c"), {
          minLength: 2,
          maxLength: 6,
        }),
        async (sources) => {
          const deliveries = new ControlledDeliveries();
          const dispatch = new AsyncDispatch(deliveries.deliver);
          sources.forEach((source, n) => {
            const value = { source, n };
            dispatch.emit(value, (queued) => queued.source !== value.source);
          });

          deliveries.settle();
          await flush();
          deliveries.settle();
          await flush();
          deliveries.settle();
          await flush();

          // The first emit delivered, then one value per source that was
          // still queued — never two for the same source.
          const deliveredAfterFirst = deliveries.calls.slice(1);
          const perSource = new Set(deliveredAfterFirst.map((c) => c.source));
          expect(perSource.size).toBe(deliveredAfterFirst.length);
        },
      ),
      { numRuns: 20 },
    );
  });

  it("delivers again after a rejected delivery", async () => {
    const deliveries = new ControlledDeliveries();
    const dispatch = new AsyncDispatch(deliveries.deliver);

    dispatch.emit({ source: "a", n: 1 });
    deliveries.fail(new Error("boom"));
    await flush();

    dispatch.emit({ source: "a", n: 2 });
    expect(deliveries.calls.map((call) => call.n)).toEqual([1, 2]);
    deliveries.settle();
    await flush();
  });
});
