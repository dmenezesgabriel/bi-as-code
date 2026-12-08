import { describe, expect, it } from "vitest";
import { AsyncMutex } from "./async-mutex";

/** A task a test settles by hand, so the next queued one stays blocked. */
class HeldTask {
  readonly started: Promise<void>;
  private markStarted!: () => void;
  resolve!: () => void;
  reject!: (cause: Error) => void;
  readonly done = new Promise<void>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });

  constructor() {
    this.started = new Promise((resolve) => {
      this.markStarted = resolve;
    });
  }

  run = async (): Promise<string> => {
    this.markStarted();
    await this.done;
    return "held";
  };
}

describe("AsyncMutex", () => {
  it("runs tasks one at a time, in the order they were queued", async () => {
    const mutex = new AsyncMutex();
    const log: string[] = [];
    const first = new HeldTask();
    const head = mutex.runExclusive(first.run);
    const second = mutex.runExclusive(async () => log.push("second"));
    const third = mutex.runExclusive(async () => log.push("third"));

    await first.started;
    expect(log).toEqual([]);
    first.resolve();
    await Promise.all([head, second, third]);

    expect(log).toEqual(["second", "third"]);
  });

  it("keeps the queue running after a task fails", async () => {
    const mutex = new AsyncMutex();
    const failure = mutex.runExclusive(async () => {
      throw new Error("registration refused");
    });
    const next = mutex.runExclusive(async () => "after");

    await expect(failure).rejects.toThrow("registration refused");
    await expect(next).resolves.toBe("after");
  });

  it("returns each task's own result to its own caller", async () => {
    const mutex = new AsyncMutex();
    const results = await Promise.all([
      mutex.runExclusive(async () => 1),
      mutex.runExclusive(async () => 2),
    ]);

    expect(results).toEqual([1, 2]);
  });
});
