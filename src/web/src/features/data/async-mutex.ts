/**
 * Serialises async tasks against one shared resource: a `runExclusive`
 * starts only after the previous one has settled, success or failure, so a
 * registration never drops a file under another registration's read.
 *
 * @example
 * const registrations = new AsyncMutex();
 * await registrations.runExclusive(() => dropAndRegister("orders"));
 */
export class AsyncMutex {
  private tail: Promise<unknown> = Promise.resolve();

  runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task, task);
    // The queue never rejects: one task's failure must not skip the next.
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
