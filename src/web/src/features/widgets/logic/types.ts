import type { ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";
import type { BranchOutcome, Resolution } from "./conditional-chain";

/** Props of `<Conditional>` — the branches it groups, in source order. */
export interface ConditionalProps {
  readonly children?: ReactNode;
}

/** The two questions a branch asks of its count. */
export type BranchCondition = "has_rows" | "no_rows";

/**
 * Props of `<If>` and `<ElseIf>` — one count of `data`'s rows under the
 * `filters` ids, asked as `condition`. `branchIndex` is placed by
 * `<Conditional>`, which owns the chain; MDX never authors it.
 */
export interface BranchProps {
  readonly data?: string;
  readonly filters?: FilterIds;
  readonly condition?: BranchCondition;
  readonly children?: ReactNode;
  readonly branchIndex?: number;
}

/** Props of `<If>` — a count of rows that renders its children when it finds some. */
export type IfProps = BranchProps;

/** Props of `<ElseIf>` — the same count, placed after another branch. */
export type ElseIfProps = BranchProps;

/** Props of `<Else>` — the branch shown when every count before it found nothing. */
export interface ElseProps {
  readonly children?: ReactNode;
  readonly branchIndex?: number;
}

/** What `<Conditional>` hands each branch: the decision, and the way to report one. */
export interface ChainHandle {
  readonly resolution: Resolution;
  readonly report: (index: number, outcome: BranchOutcome) => void;
}
