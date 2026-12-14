import { useContext, useEffect } from "react";
import type { ReactElement, ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";
import { holdsFilterValue } from "../../filters/filter-value";
import type { RowCount } from "../../filters/row-count";
import { useRowCount } from "../../filters/row-count";
import { useFilterValue } from "../../filters/use-filter-value";
import { WidgetError } from "../markdown/states";
import type { BranchOutcome } from "./conditional-chain";
import { failed, MATCHED, UNDECIDED, UNMATCHED } from "./conditional-chain";
import { ChainContext } from "./conditional-context";
import type {
  BranchProps,
  ChainHandle,
  ElseIfProps,
  FilterCondition,
  IfProps,
  RowCondition,
} from "./types";

/** The tag a branch body reports under, for the alert that names it. */
type RowBranchTag = "If" | "ElseIf";

/** A branch asking a count of `data`'s rows under the `filters` ids. */
interface RowsSource {
  readonly kind: "rows";
  readonly data: string;
  readonly filters: FilterIds | undefined;
  readonly condition: RowCondition;
}

/** A branch asking whether the `filter` id holds a value. */
interface ValueSource {
  readonly kind: "value";
  readonly filter: string;
  readonly condition: FilterCondition;
}

/** What one branch reads, once its props pass the contract. */
type BranchSource = RowsSource | ValueSource;

/**
 * The `<If>` MDX widget — a `<Conditional>` branch that finds some rows under
 * the `filters` ids (or a value held by the `filter` id) and shows its
 * children when the answer is `condition` (`has_rows` or `has_value` by
 * default). The last count stays while a newer one runs, so a filter change
 * never blanks the branch the reader is in. Mounted outside `<Conditional>`
 * it reports the misuse inline.
 *
 * @example
 * <Conditional>
 *   <If data="order_detail" filters={["q"]}><Callout>…</Callout></If>
 *   <If filter="channel" condition="no_value"><Callout>Pick a channel</Callout></If>
 * </Conditional>
 */
export function If(props: IfProps): ReactElement | null {
  return <RowBranch tag="If" {...props} />;
}

/**
 * The `<ElseIf>` MDX widget — `<If>` under the second name an authored chain
 * reads with; the sources, the settled hold and the error faces are the same
 * code, so the two cannot drift.
 *
 * @example
 * <Conditional><If …>a</If><ElseIf filter="q">b</ElseIf><Else>c</Else></Conditional>
 */
export function ElseIf(props: ElseIfProps): ReactElement | null {
  return <RowBranch tag="ElseIf" {...props} />;
}

/** The message a branch shows when it sits where no chain can decide it. */
const MISUSE = "must be a direct child of <Conditional>";

/** One branch: validates its props, then reads the source they named. */
function RowBranch({
  tag,
  ...props
}: BranchProps & { readonly tag: RowBranchTag }): ReactElement | null {
  const chain = useContext(ChainContext);
  const branchIndex = props.branchIndex;
  if (chain === undefined || branchIndex === undefined) {
    return <WidgetError name={tag} message={MISUSE} />;
  }
  const source = branchSource(tag, props);
  if (typeof source === "string") {
    return <WidgetError name={tag} message={source} />;
  }
  if (source.kind === "value") {
    return (
      <ValueBranch source={source} branchIndex={branchIndex} chain={chain}>
        {props.children}
      </ValueBranch>
    );
  }
  return (
    <CountingBranch source={source} branchIndex={branchIndex} chain={chain}>
      {props.children}
    </CountingBranch>
  );
}

/**
 * The source a branch's props name — exactly one of `data` (with `filters`)
 * or `filter` — with `condition` checked against that source's own pair, or
 * the message saying which clause the props broke.
 */
function branchSource(
  tag: RowBranchTag,
  { data, filter, filters, condition }: BranchProps,
): BranchSource | string {
  const namedData = data !== undefined && data !== "";
  const namedFilter = filter !== undefined && filter !== "";
  if (namedData && namedFilter) {
    return `<${tag}> takes either a data prop or a filter prop, not both`;
  }
  if (namedData) return rowsSource(data, filters, condition);
  if (namedFilter) return valueSource(filter, condition);
  return `<${tag}> requires a data prop naming a query, or a filter prop naming a filter`;
}

/** A count branch, with the row-condition pair it alone accepts. */
function rowsSource(
  data: string,
  filters: FilterIds | undefined,
  condition: BranchProps["condition"],
): RowsSource | string {
  if (condition === undefined) {
    return { kind: "rows", data, filters, condition: "has_rows" };
  }
  if (condition !== "has_rows" && condition !== "no_rows") {
    return `condition="${String(condition)}" is not one of has_rows, no_rows`;
  }
  return { kind: "rows", data, filters, condition };
}

/** A value branch, with the value-condition pair it alone accepts. */
function valueSource(
  filter: string,
  condition: BranchProps["condition"],
): ValueSource | string {
  if (condition === undefined) {
    return { kind: "value", filter, condition: "has_value" };
  }
  if (condition !== "has_value" && condition !== "no_value") {
    return `condition="${String(condition)}" on a filter is not one of has_value, no_value`;
  }
  return { kind: "value", filter, condition };
}

/**
 * Reports this branch's outcome to the chain and answers whether it is the
 * branch on screen. Reporting from an effect keeps the chain's state out of
 * the render pass; the decision itself stays with the chain, which owns
 * source order.
 */
function useBranchOnScreen(
  chain: ChainHandle,
  branchIndex: number,
  outcome: BranchOutcome,
): boolean {
  useEffect(() => {
    chain.report(branchIndex, outcome);
  }, [chain, branchIndex, outcome]);
  return (
    chain.resolution.kind === "matched" &&
    chain.resolution.index === branchIndex
  );
}

/**
 * The branch's count, reported to the chain that decides what renders. The
 * outcome comes from the settled count, so an in-flight re-query keeps the
 * previous decision on screen until a new one lands.
 */
function CountingBranch({
  source,
  branchIndex,
  chain,
  children,
}: {
  readonly source: RowsSource;
  readonly branchIndex: number;
  readonly chain: ChainHandle;
  readonly children?: ReactNode;
}): ReactElement | null {
  const read = useRowCount(source.data, source.filters);
  const outcome = countOutcome(source.data, source.condition, read);
  const onScreen = useBranchOnScreen(chain, branchIndex, outcome);
  return onScreen ? <>{children}</> : null;
}

/**
 * The branch's filter value, reported to the chain. A filter read is
 * synchronous and cannot fail, so this source has no undecided state — the
 * value the URL or the reader holds decides on the first paint.
 */
function ValueBranch({
  source,
  branchIndex,
  chain,
  children,
}: {
  readonly source: ValueSource;
  readonly branchIndex: number;
  readonly chain: ChainHandle;
  readonly children?: ReactNode;
}): ReactElement | null {
  const value = useFilterValue(source.filter);
  const held = holdsFilterValue(value);
  const outcome =
    held === (source.condition === "has_value") ? MATCHED : UNMATCHED;
  const onScreen = useBranchOnScreen(chain, branchIndex, outcome);
  return onScreen ? <>{children}</> : null;
}

/** What `condition` said about the count — a failure or a missing fence fails the chain. */
function countOutcome(
  data: string,
  condition: RowCondition,
  read: RowCount,
): BranchOutcome {
  if (read.result === undefined) return failed(`no query named "${data}"`);
  if (read.result.status === "error") return failed(read.result.message);
  if (read.count === undefined) return UNDECIDED;
  const hasRows = read.count > 0;
  return hasRows === (condition === "has_rows") ? MATCHED : UNMATCHED;
}
