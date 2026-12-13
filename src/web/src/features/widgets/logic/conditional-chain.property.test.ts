import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  declareChain,
  failed,
  MATCHED,
  resolveChain,
  UNDECIDED,
  UNMATCHED,
  withOutcome,
} from "./conditional-chain";
import type { BranchOutcome, BranchTag } from "./conditional-chain";

const TAGS: BranchTag[] = ["If", "ElseIf", "Else"];

/** One branch as an author wrote it and as its count reported. */
interface AuthoredBranch {
  readonly tag: BranchTag;
  readonly outcome: BranchOutcome;
}

const outcomeArb = fc.oneof(
  fc.constant(UNDECIDED),
  fc.constant(MATCHED),
  fc.constant(UNMATCHED),
  fc.string({ maxLength: 12 }).map((message) => failed(message)),
);

const chainArb: fc.Arbitrary<AuthoredBranch[]> = fc.array(
  fc.record({ tag: fc.constantFrom(...TAGS), outcome: outcomeArb }),
  { maxLength: 8 },
);

function build(branches: readonly AuthoredBranch[]) {
  return branches.reduce(
    (chain, branch, index) => withOutcome(chain, index, branch.outcome),
    declareChain(branches.map((branch) => branch.tag)),
  );
}

/** A branch whose outcome the walk consults — `<Else>` decides without one. */
function consulted(branch: AuthoredBranch): boolean {
  return branch.tag !== "Else";
}

/** `index` of a resolution that names a branch, or `-1`. */
function decidedIndex(resolution: ReturnType<typeof resolveChain>): number {
  return resolution.kind === "matched" || resolution.kind === "failed"
    ? resolution.index
    : -1;
}

describe("conditional chain invariants", () => {
  it("resolves to exactly one of pending, matched, exhausted or failed", () => {
    fc.assert(
      fc.property(chainArb, (branches) => {
        const resolution = resolveChain(build(branches));

        expect(["pending", "matched", "exhausted", "failed"]).toContain(
          resolution.kind,
        );
      }),
    );
  });

  it("renders a branch only when every earlier branch counted no rows", () => {
    fc.assert(
      fc.property(chainArb, (branches) => {
        const resolution = resolveChain(build(branches));
        fc.pre(resolution.kind === "matched");

        const index = decidedIndex(resolution);
        const winners = branches[index];

        expect(
          winners?.tag === "Else" || winners?.outcome.kind === "matched",
        ).toBe(true);
        expect(
          branches
            .slice(0, index)
            .every(
              (earlier) =>
                consulted(earlier) && earlier.outcome.kind === "unmatched",
            ),
        ).toBe(true);
      }),
    );
  });

  it("fails only on a decisive error at or before the first match", () => {
    fc.assert(
      fc.property(chainArb, (branches) => {
        const resolution = resolveChain(build(branches));
        fc.pre(resolution.kind === "failed");

        const index = decidedIndex(resolution);
        const branch = branches[index];

        expect(branch?.outcome.kind).toBe("failed");
        expect(
          branches
            .slice(0, index)
            .every(
              (earlier) =>
                consulted(earlier) && earlier.outcome.kind === "unmatched",
            ),
        ).toBe(true);
        expect(resolution.kind === "failed" ? resolution.message : "").toBe(
          branch?.outcome.kind === "failed" ? branch.outcome.message : "",
        );
      }),
    );
  });

  it("is pending only while a branch before any decision is undecided", () => {
    fc.assert(
      fc.property(chainArb, (branches) => {
        const resolution = resolveChain(build(branches));
        fc.pre(resolution.kind === "pending");

        const undecided = branches.findIndex(
          (branch) => consulted(branch) && branch.outcome.kind === "undecided",
        );

        expect(undecided).toBeGreaterThanOrEqual(0);
        expect(
          branches
            .slice(0, undecided)
            .every(
              (earlier) =>
                consulted(earlier) && earlier.outcome.kind === "unmatched",
            ),
        ).toBe(true);
      }),
    );
  });

  it("is exhausted only when every branch counted and none matched", () => {
    fc.assert(
      fc.property(chainArb, (branches) => {
        const resolution = resolveChain(build(branches));
        fc.pre(resolution.kind === "exhausted");

        expect(
          branches.every(
            (branch) =>
              consulted(branch) && branch.outcome.kind === "unmatched",
          ),
        ).toBe(true);
      }),
    );
  });

  it("keeps its decision when branches are appended after it", () => {
    fc.assert(
      fc.property(chainArb, chainArb, (branches, appended) => {
        const resolution = resolveChain(build(branches));
        fc.pre(resolution.kind === "matched" || resolution.kind === "failed");

        expect(resolveChain(build([...branches, ...appended]))).toEqual(
          resolution,
        );
      }),
    );
  });

  it("re-reports one branch's outcome without disturbing the others", () => {
    fc.assert(
      fc.property(chainArb, outcomeArb, fc.nat(), (branches, outcome, at) => {
        fc.pre(at < branches.length);

        const chain = build(branches);
        const next = withOutcome(chain, at, outcome);

        next.forEach((branch, index) => {
          if (index !== at) expect(branch).toBe(chain[index]);
        });
      }),
    );
  });
});
