import { describe, expect, it } from "vitest";
import { FakeScheduler } from "../../test/lib/fake-scheduler.js";
import {
  recheckAfterWatcherThrottle,
  recheckSince,
  WATCHER_CHANGE_THROTTLE_MS,
} from "./missed-write-recheck.js";

/** A file whose text the test rewrites between reads. */
class FakeSource {
  constructor(public text: string | undefined) {}

  readonly read = (): string | undefined => this.text;
}

describe("recheckSince", () => {
  it("reports a version that moved away from the one the handler saw", () => {
    // Arrange
    const scheduler = new FakeScheduler();
    let version: number | undefined = 10;
    const moved: number[] = [];
    recheckSince(
      10,
      () => version,
      () => moved.push(version!),
      scheduler.schedule,
    );

    // Act
    version = 20;
    scheduler.runAll();

    // Assert
    expect(moved).toEqual([20]);
  });

  it("stays quiet when the version returned to the one the handler saw", () => {
    // Arrange
    const scheduler = new FakeScheduler();
    let version: number | undefined = 10;
    let moved = 0;
    recheckSince(
      10,
      () => version,
      () => moved++,
      scheduler.schedule,
    );

    // Act
    scheduler.runAll();

    // Assert
    expect(moved).toBe(0);
  });
});

describe("recheckAfterWatcherThrottle", () => {
  it("reports a write that landed inside the watcher's throttle window", () => {
    // Arrange
    const scheduler = new FakeScheduler();
    const source = new FakeSource("export default { title: 'A' };");
    const missed: string[] = [];
    recheckAfterWatcherThrottle(
      source.read,
      () => missed.push(source.text!),
      scheduler.schedule,
    );

    // Act
    source.text = "export default { title: 'B' };";
    scheduler.runAll();

    // Assert
    expect(missed).toEqual(["export default { title: 'B' };"]);
  });

  it("stays quiet when the file has not changed since the reported write", () => {
    const scheduler = new FakeScheduler();
    const source = new FakeSource("export default {};");
    let missed = 0;
    recheckAfterWatcherThrottle(
      source.read,
      () => missed++,
      scheduler.schedule,
    );

    scheduler.runAll();

    expect(missed).toBe(0);
  });

  it("reports a file deleted inside the window", () => {
    const scheduler = new FakeScheduler();
    const source = new FakeSource("export default {};");
    let missed = 0;
    recheckAfterWatcherThrottle(
      source.read,
      () => missed++,
      scheduler.schedule,
    );

    source.text = undefined;
    scheduler.runAll();

    expect(missed).toBe(1);
  });

  it("looks again only once the throttle window has closed", () => {
    const scheduler = new FakeScheduler();

    recheckAfterWatcherThrottle(
      () => "",
      () => {},
      scheduler.schedule,
    );

    expect(scheduler.delays).toHaveLength(1);
    expect(scheduler.delays[0]).toBeGreaterThan(WATCHER_CHANGE_THROTTLE_MS);
  });
});
