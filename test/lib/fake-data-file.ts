import type { DataUpdate } from "../../src/engine/data-update.js";
import type { DataFileRefresh } from "../../src/engine/data-file-refresh.js";

/**
 * A watched `data/` file whose pushes and versions a test scripts: pushes
 * answer from `outcomes` (the last one repeating) and versions from
 * `versions`, so the sequence a recheck sees is decided by the test, not by
 * the filesystem's clock.
 *
 * @example
 * const file = new ScriptedDataFile([null, { path: "data/a.csv", version: 2 }], [1, 2]);
 * await refreshDataFile(file, scheduler.schedule); // pushes twice
 */
export class ScriptedDataFile implements DataFileRefresh {
  /** Every push that returned a version, in push order. */
  readonly pushed: DataUpdate[] = [];
  /** Every version announced, in announce order. */
  readonly announced: DataUpdate[] = [];
  /** How many times a push ran, announced or not. */
  pushes = 0;
  private versionReads = 0;

  constructor(
    private readonly outcomes: ReadonlyArray<DataUpdate | null>,
    private readonly versions: ReadonlyArray<number | undefined>,
  ) {
    if (outcomes.length === 0 || versions.length === 0)
      throw new Error("ScriptedDataFile needs one outcome and one version");
  }

  readonly push = async (): Promise<DataUpdate | null> => {
    const outcome =
      this.outcomes[Math.min(this.pushes++, this.outcomes.length - 1)] ?? null;
    if (outcome) this.pushed.push(outcome);
    return outcome;
  };

  readonly version = (): number | undefined =>
    this.versions[Math.min(this.versionReads++, this.versions.length - 1)];

  readonly announce = (update: DataUpdate): void => {
    this.announced.push(update);
  };
}
