import type { Schedule } from "../../src/engine/missed-write-recheck.js";

/**
 * Holds a recheck's callback until a test runs it, so a wait for the watcher's
 * throttle window is observable without real time passing.
 *
 * @example
 * const scheduler = new FakeScheduler();
 * recheckSince(1, () => 2, onMissed, scheduler.schedule);
 * scheduler.runAll(); // onMissed ran once
 */
export class FakeScheduler {
  /** The delay each scheduled callback asked for, in schedule order. */
  readonly delays: number[] = [];
  private readonly callbacks: Array<() => void> = [];

  readonly schedule: Schedule = (callback, delayMs) => {
    this.callbacks.push(callback);
    this.delays.push(delayMs);
  };

  /** Runs every callback scheduled so far, once, in schedule order. */
  runAll(): void {
    this.callbacks.splice(0).forEach((callback) => callback());
  }

  /**
   * Runs every scheduled callback, then lets a fire-and-forget callback's
   * promises settle — what a recheck that pushes asynchronously needs.
   */
  async runAllAndSettle(): Promise<void> {
    this.runAll();
    await new Promise((resolve) => setImmediate(resolve));
  }
}
