import { useContext, useEffect } from "react";
import type { ReactElement, ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";
import type { RowCount } from "../../filters/row-count";
import { useRowCount } from "../../filters/row-count";
import { WidgetError } from "../markdown/states";
import type { BranchOutcome } from "./conditional-chain";
import { failed, MATCHED, UNDECIDED, UNMATCHED } from "./conditional-chain";
import { ChainContext } from "./conditional-context";
import type {
  BranchCondition,
  BranchProps,
  ChainHandle,
  ElseIfProps,
  IfProps,
} from "./types";

/** The tag a branch body reports under, for the alert that names it. */
type RowBranchTag = "If" | "ElseIf";

/** What a validated, chain-attached branch passes to its count. */
interface CountingBranchProps {
  readonly data: string;
  readonly filters: FilterIds | undefined;
  readonly condition: BranchCondition;
  readonly branchIndex: number;
  readonly chain: ChainHandle;
  readonly children?: ReactNode;
}

/**
 * The `<If>` MDX widget — a `<Conditional>` branch that counts `data`'s rows
 * under the `filters` ids and shows its children when the count answers
 * `condition` (`has_rows` by default). The last count stays while a newer
 * one runs, so a filter change never blanks the branch the reader is in.
 * Mounted outside `<Conditional>` it reports the misuse inline.
 *
 * @example
 * <Conditional>
 *   <If data="order_detail" filters={["q"]}><Callout>…</Callout></If>
 * </Conditional>
 */
export function If(props: IfProps): ReactElement | null {
  return <RowBranch tag="If" {...props} />;
}

/**
 * The `<ElseIf>` MDX widget — `<If>` under the second name an authored chain
 * reads with; the count, the settled hold and the error faces are the same
 * code, so the two cannot drift.
 *
 * @example
 * <Conditional><If …>a</If><ElseIf data="kpi">b</ElseIf><Else>c</Else></Conditional>
 */
export function ElseIf(props: ElseIfProps): ReactElement | null {
  return <RowBranch tag="ElseIf" {...props} />;
}

/** One count-driven branch: validates its props, then counts. */
function RowBranch({
  tag,
  data,
  filters,
  condition = "has_rows",
  children,
  branchIndex,
}: BranchProps & { readonly tag: RowBranchTag }): ReactElement | null {
  const chain = useContext(ChainContext);
  if (chain === undefined) {
    return (
      <WidgetError
        name={tag}
        message="must be a direct child of <Conditional>"
      />
    );
  }
  if (branchIndex === undefined) {
    return (
      <WidgetError
        name={tag}
        message="must be a direct child of <Conditional>"
      />
    );
  }
  const invalid = invalidBranch(tag, data, condition);
  if (invalid !== undefined)
    return <WidgetError name={tag} message={invalid} />;
  if (data === undefined) return null;
  return (
    <CountingBranch
      data={data}
      filters={filters}
      condition={condition}
      branchIndex={branchIndex}
      chain={chain}
    >
      {children}
    </CountingBranch>
  );
}

/**
 * The branch's count, reported to the chain that decides what renders. The
 * outcome comes from the settled count, so an in-flight re-query keeps the
 * previous decision on screen until a new one lands.
 */
function CountingBranch({
  data,
  filters,
  condition,
  branchIndex,
  chain,
  children,
}: CountingBranchProps): ReactElement | null {
  const read = useRowCount(data, filters);
  const outcome = branchOutcome(data, condition, read);
  useEffect(() => {
    chain.report(branchIndex, outcome);
  }, [chain, branchIndex, outcome]);
  const active =
    chain.resolution.kind === "matched" &&
    chain.resolution.index === branchIndex;
  return active ? <>{children}</> : null;
}

/** What `condition` said about the read — a failure or a missing fence fails the chain. */
function branchOutcome(
  data: string,
  condition: BranchCondition,
  read: RowCount,
): BranchOutcome {
  if (read.result === undefined) return failed(`no query named "${data}"`);
  if (read.result.status === "error") return failed(read.result.message);
  if (read.count === undefined) return UNDECIDED;
  const hasRows = read.count > 0;
  return hasRows === (condition === "has_rows") ? MATCHED : UNMATCHED;
}

/** The message for a branch whose own props break the contract, if any. */
function invalidBranch(
  tag: RowBranchTag,
  data: string | undefined,
  condition: BranchCondition | string,
): string | undefined {
  if (data === undefined || data === "") {
    return `<${tag}> requires a data prop naming a query`;
  }
  if (condition !== "has_rows" && condition !== "no_rows") {
    return `condition="${String(condition)}" is not one of has_rows, no_rows`;
  }
  return undefined;
}
