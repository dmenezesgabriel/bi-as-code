/**
 * The tags a `<Conditional>` groups, in the order an author wrote them.
 * `<Else>` decides by itself; the other two carry a count.
 */
export type BranchTag = "If" | "ElseIf" | "Else";

/**
 * What one branch has decided so far: still counting, its count matched,
 * its count was zero, or its count failed. `failed` carries the message the
 * chain shows, so the branch that broke is the one named.
 */
export type BranchOutcome =
  | { readonly kind: "undecided" }
  | { readonly kind: "matched" }
  | { readonly kind: "unmatched" }
  | { readonly kind: "failed"; readonly message: string };

/** One authored branch and the outcome its count reported. */
export interface Branch {
  readonly tag: BranchTag;
  readonly outcome: BranchOutcome;
}

/**
 * What the chain shows: nothing yet, the branch at `index`, nothing because
 * every branch counted zero and no `<Else>` was authored, or the failure of
 * the branch at `index`.
 */
export type Resolution =
  | { readonly kind: "pending" }
  | { readonly kind: "matched"; readonly index: number }
  | { readonly kind: "exhausted" }
  | {
      readonly kind: "failed";
      readonly index: number;
      readonly tag: BranchTag;
      readonly message: string;
    };

/** A branch whose count has not landed yet. */
export const UNDECIDED: BranchOutcome = { kind: "undecided" };
/** A branch whose count found rows. */
export const MATCHED: BranchOutcome = { kind: "matched" };
/** A branch whose count found no rows. */
export const UNMATCHED: BranchOutcome = { kind: "unmatched" };

/**
 * A branch whose count failed, carrying the query's message.
 *
 * @example
 * failed('Catalog Error: Table orders does not exist');
 */
export function failed(message: string): BranchOutcome {
  return { kind: "failed", message };
}

/**
 * The chain of a `<Conditional>` from the tags its children declare, every
 * branch still undecided.
 *
 * @example
 * declareChain(["If", "ElseIf", "Else"]);
 */
export function declareChain(tags: readonly BranchTag[]): readonly Branch[] {
  return tags.map((tag) => ({ tag, outcome: UNDECIDED }));
}

/**
 * `chain` with one branch's outcome replaced. Returns `chain` itself when
 * nothing changed or no branch sits at `index`, so a branch that reports the
 * same decision on every render never re-renders the chain.
 *
 * @example
 * withOutcome(chain, 1, MATCHED);
 */
export function withOutcome(
  chain: readonly Branch[],
  index: number,
  outcome: BranchOutcome,
): readonly Branch[] {
  const branch = chain[index];
  if (branch === undefined) return chain;
  if (sameOutcome(branch.outcome, outcome)) return chain;
  return chain.map((current, at) =>
    at === index ? { ...current, outcome } : current,
  );
}

/**
 * The chain's decision, walked in source order: the first branch that
 * decides ends the walk. `<Else>` decides by matching; an undecided branch
 * holds the whole chain (the branches after it never hide content that a
 * previous count already chose), and a failure at or before the first match
 * fails the chain. A failure after the match is never reached — nothing
 * would render it.
 *
 * @example
 * resolveChain(chain); // { kind: "matched", index: 0 }
 */
export function resolveChain(chain: readonly Branch[]): Resolution {
  for (const [index, branch] of chain.entries()) {
    const decision = decideBranch(branch, index);
    if (decision !== undefined) return decision;
  }
  return { kind: "exhausted" };
}

/** What `branch` forces, or `undefined` when the walk continues. */
function decideBranch(branch: Branch, index: number): Resolution | undefined {
  if (branch.tag === "Else") return { kind: "matched", index };
  if (branch.outcome.kind === "unmatched") return undefined;
  if (branch.outcome.kind === "matched") return { kind: "matched", index };
  if (branch.outcome.kind === "failed") {
    return {
      kind: "failed",
      index,
      tag: branch.tag,
      message: branch.outcome.message,
    };
  }
  return { kind: "pending" };
}

function sameOutcome(a: BranchOutcome, b: BranchOutcome): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind !== "failed" || b.kind !== "failed") return true;
  return a.message === b.message;
}
