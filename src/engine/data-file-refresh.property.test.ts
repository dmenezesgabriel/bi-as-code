import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { refreshDataFile } from "./data-file-refresh.js";
import type { DataUpdate } from "./data-update.js";
import { FakeScheduler } from "../../test/lib/fake-scheduler.js";
import { ScriptedDataFile } from "../../test/lib/fake-data-file.js";
import { WATCHER_CHANGE_THROTTLE_MS } from "./missed-write-recheck.js";

const update = (version: number): DataUpdate => ({
  path: "data/a.csv",
  version,
});

interface Script {
  /** The push the reported change runs refreshed a version. */
  pushedNow: boolean;
  /** The watched file's version moved before the throttle window closed. */
  moved: boolean;
  /** The push the recheck runs refreshes the moved version. */
  pushedLate: boolean;
}

const script = fc.record<Script>({
  pushedNow: fc.boolean(),
  moved: fc.boolean(),
  pushedLate: fc.boolean(),
});

/** Runs one scripted change to its end — the recheck's push included. */
async function runScript(
  steps: Script,
): Promise<{ file: ScriptedDataFile; scheduler: FakeScheduler }> {
  const file = new ScriptedDataFile(
    steps.pushedNow ? [update(1)] : [null, steps.pushedLate ? update(2) : null],
    steps.moved ? [1, 2] : [1, 1],
  );
  const scheduler = new FakeScheduler();
  await refreshDataFile(file, scheduler.schedule);
  await scheduler.runAllAndSettle();
  return { file, scheduler };
}

describe("refreshDataFile invariants", () => {
  it("announces exactly the pushes that returned a version", async () => {
    await fc.assert(
      fc.asyncProperty(script, async (steps) => {
        const { file } = await runScript(steps);

        expect(file.announced).toEqual(file.pushed);
      }),
    );
  });

  it("pushes at most twice for one reported change", async () => {
    await fc.assert(
      fc.asyncProperty(script, async (steps) => {
        const { file } = await runScript(steps);

        expect(file.pushes).toBeLessThanOrEqual(2);
      }),
    );
  });

  it("looks at the file once more whatever its own push reported", async () => {
    await fc.assert(
      fc.asyncProperty(script, async (steps) => {
        const { scheduler } = await runScript(steps);

        expect(scheduler.delays).toHaveLength(1);
        expect(scheduler.delays[0]).toBeGreaterThan(WATCHER_CHANGE_THROTTLE_MS);
      }),
    );
  });
});
