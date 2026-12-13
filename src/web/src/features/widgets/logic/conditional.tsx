import { cloneElement, useCallback, useState } from "react";
import type { ReactElement } from "react";
import { WidgetError } from "../markdown/states";
import type { BranchChild } from "./collect-branches";
import { collectBranches } from "./collect-branches";
import type { Branch, BranchOutcome } from "./conditional-chain";
import { declareChain, resolveChain, withOutcome } from "./conditional-chain";
import { ChainContext } from "./conditional-context";
import type { ConditionalProps } from "./types";

/**
 * The `<Conditional>` MDX widget — groups `<If>`/`<ElseIf>`/`<Else>`
 * branches and renders the first one whose count answers its condition,
 * walked in the order the author wrote them. Every branch counts as soon as
 * the page mounts, so a later filter change re-decides without a reload; the
 * branches after the match stay mounted but hidden, and each one keeps its
 * own query result across the decision. A failed count renders one alert
 * naming the branch and the query's message; nothing shows while the first
 * count is in flight.
 *
 * @example
 * <Conditional>
 *   <If data="order_detail" filters={["q"]}>rows match the search</If>
 *   <Else>no region matches your search</Else>
 * </Conditional>
 */
export function Conditional({ children }: ConditionalProps): ReactElement {
  const branches = collectBranches(children);
  if (typeof branches === "string") {
    return <WidgetError name="Conditional" message={branches} />;
  }
  return <Chain branches={branches} />;
}

/**
 * The chain's state, one component down from `<Conditional>` so the child
 * contract is checked before any hook runs. The declared tags are fixed for
 * the mount — MDX children do not change under a rendered page — and only
 * each branch's outcome moves.
 */
function Chain({ branches }: { branches: BranchChild[] }): ReactElement {
  const [chain, setChain] = useState<readonly Branch[]>(() =>
    declareChain(branches.map((branch) => branch.tag)),
  );
  const report = useCallback((index: number, outcome: BranchOutcome) => {
    setChain((current) => withOutcome(current, index, outcome));
  }, []);
  const resolution = resolveChain(chain);
  return (
    <ChainContext.Provider value={{ resolution, report }}>
      {resolution.kind === "failed" && (
        <WidgetError
          name={resolution.tag}
          message={`could not count its rows: ${resolution.message}`}
        />
      )}
      {branches.map((branch, index) =>
        cloneElement(branch.element, { branchIndex: index }),
      )}
    </ChainContext.Provider>
  );
}
