import { describe, expect, it } from "vitest";
import { refreshDataFile } from "./data-file-refresh.js";
import type { DataUpdate } from "./data-update.js";
import { FakeScheduler } from "../../test/lib/fake-scheduler.js";
import { ScriptedDataFile } from "../../test/lib/fake-data-file.js";
import { WATCHER_CHANGE_THROTTLE_MS } from "./missed-write-recheck.js";

const PUSHED: DataUpdate = { path: "data/a.csv", version: 20 };

describe("refreshDataFile", () => {
  it("announces the version its push refreshed", async () => {
    // Arrange
    const file = new ScriptedDataFile([PUSHED], [10]);
    const scheduler = new FakeScheduler();

    // Act
    const update = await refreshDataFile(file, scheduler.schedule);

    // Assert
    expect(update).toBe(PUSHED);
    expect(file.announced).toEqual([PUSHED]);
    expect(file.pushes).toBe(1);
  });

  it("pushes the version that arrived after a change that refreshed nothing", async () => {
    // Arrange: an editor that truncates first reports a 0-byte file, which
    // refreshes nothing; the write that fills it is swallowed by the
    // watcher's change throttle.
    const file = new ScriptedDataFile([null, PUSHED], [10, 20]);
    const scheduler = new FakeScheduler();

    // Act
    const update = await refreshDataFile(file, scheduler.schedule);
    await scheduler.runAllAndSettle();

    // Assert
    expect(update).toBeNull();
    expect(file.pushes).toBe(2);
    expect(file.announced).toEqual([PUSHED]);
  });

  it("pushes the version that arrived after a change that refreshed an older one", async () => {
    // Arrange: a save immediately followed by a formatter writes twice inside
    // one throttle window, so only the first write is reported.
    const first: DataUpdate = { path: "data/a.csv", version: 10 };
    const second: DataUpdate = { path: "data/a.csv", version: 20 };
    const file = new ScriptedDataFile([first, second], [10, 20]);
    const scheduler = new FakeScheduler();

    // Act
    await refreshDataFile(file, scheduler.schedule);
    await scheduler.runAllAndSettle();

    // Assert
    expect(file.announced).toEqual([first, second]);
  });

  it("stays quiet when the file has not moved since the change was reported", async () => {
    // Arrange
    const file = new ScriptedDataFile([null], [10, 10]);
    const scheduler = new FakeScheduler();

    // Act
    await refreshDataFile(file, scheduler.schedule);
    await scheduler.runAllAndSettle();

    // Assert
    expect(file.pushes).toBe(1);
    expect(file.announced).toEqual([]);
  });

  it("looks again only once the watcher's throttle window has closed", async () => {
    // Arrange
    const scheduler = new FakeScheduler();

    // Act
    await refreshDataFile(
      new ScriptedDataFile([null], [10, 20]),
      scheduler.schedule,
    );

    // Assert
    expect(scheduler.delays).toHaveLength(1);
    expect(scheduler.delays[0]).toBeGreaterThan(WATCHER_CHANGE_THROTTLE_MS);
  });
});
