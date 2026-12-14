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
import type { BranchOutcome } from "./conditional-chain";

/** A chain of `If`/`ElseIf`/`Else` branches with the outcomes given in order. */
function chainOf(
  tags: readonly ("If" | "ElseIf" | "Else")[],
  outcomes: readonly BranchOutcome[],
) {
  return outcomes.reduce(
    (chain, outcome, index) => withOutcome(chain, index, outcome),
    declareChain(tags),
  );
}

describe("resolveChain", () => {
  it("matches the first true branch and ignores a later true one", () => {
    const chain = chainOf(["If", "If"], [MATCHED, MATCHED]);

    expect(resolveChain(chain)).toEqual({ kind: "matched", index: 0 });
  });

  it("is pending while a branch before the first match has not counted", () => {
    const chain = chainOf(["If", "ElseIf"], [UNDECIDED, MATCHED]);

    expect(resolveChain(chain)).toEqual({ kind: "pending" });
  });

  it("fails the chain on an error before any match, naming the branch", () => {
    const chain = chainOf(
      ["If", "ElseIf", "Else"],
      [UNMATCHED, failed("Catalog Error: Table orders does not exist")],
    );

    expect(resolveChain(chain)).toEqual({
      kind: "failed",
      index: 1,
      tag: "ElseIf",
      message: "Catalog Error: Table orders does not exist",
    });
  });

  it("keeps the match when an error sits after it", () => {
    const chain = chainOf(["If", "ElseIf"], [MATCHED, failed("boom")]);

    expect(resolveChain(chain)).toEqual({ kind: "matched", index: 0 });
  });

  it("matches <Else> once every earlier branch counted no rows", () => {
    const chain = chainOf(["If", "ElseIf", "Else"], [UNMATCHED, UNMATCHED]);

    expect(resolveChain(chain)).toEqual({ kind: "matched", index: 2 });
  });

  it("is pending rather than reaching <Else> while a branch is undecided", () => {
    const chain = chainOf(["If", "Else"], [UNDECIDED]);

    expect(resolveChain(chain)).toEqual({ kind: "pending" });
  });

  it("is exhausted when every branch counted and none matched", () => {
    const chain = chainOf(["If", "ElseIf"], [UNMATCHED, UNMATCHED]);

    expect(resolveChain(chain)).toEqual({ kind: "exhausted" });
  });

  it("is exhausted for an empty chain", () => {
    expect(resolveChain(declareChain([]))).toEqual({ kind: "exhausted" });
  });
});

describe("withOutcome", () => {
  it("keeps the chain object when the outcome did not change", () => {
    const chain = chainOf(["If"], [MATCHED]);

    expect(withOutcome(chain, 0, MATCHED)).toBe(chain);
  });

  it("replaces one branch's outcome without touching its neighbours", () => {
    const chain = chainOf(["If", "ElseIf"], [MATCHED, UNMATCHED]);

    const next = withOutcome(chain, 1, MATCHED);

    expect(next[0]).toBe(chain[0]);
    expect(next[1]?.outcome).toEqual(MATCHED);
  });

  it("ignores an index no branch occupies", () => {
    const chain = chainOf(["If"], [UNMATCHED]);

    expect(withOutcome(chain, 3, MATCHED)).toBe(chain);
  });
});
