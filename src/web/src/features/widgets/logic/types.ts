import type { ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";
import type { BranchOutcome, Resolution } from "./conditional-chain";

/** Props of `<Conditional>` — the branches it groups, in source order. */
export interface ConditionalProps {
  readonly children?: ReactNode;
}

/** The two questions a branch asks of a fence's row count. */
export type RowCondition = "has_rows" | "no_rows";

/** The two questions a branch asks of a filter's value. */
export type FilterCondition = "has_value" | "no_value";

/** Every condition a branch accepts; which pair is legal follows its source. */
export type BranchCondition = RowCondition | FilterCondition;

/**
 * Props of `<If>` and `<ElseIf>` — one question about one source, asked as
 * `condition`: either a count of `data`'s rows under the `filters` ids, or
 * the value held by the `filter` id. Exactly one source is required.
 * `branchIndex` is placed by `<Conditional>`, which owns the chain; MDX
 * never authors it.
 */
export interface BranchProps {
  readonly data?: string;
  readonly filter?: string;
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

/**
 * Props of `<Repeat>` — one section per distinct non-null value of `column`
 * in `data`'s rows, each section holding the filter `id` at that value and
 * labelled by `title` with `{value}` substituted (the value alone when
 * `title` is absent). `filters` narrows which values the fence yields.
 */
export interface RepeatProps {
  readonly data?: string;
  readonly column?: string;
  readonly id?: string;
  readonly filters?: FilterIds;
  readonly title?: string;
  readonly children?: ReactNode;
}
