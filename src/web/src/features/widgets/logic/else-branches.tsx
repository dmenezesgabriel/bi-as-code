import { useContext } from "react";
import type { ReactElement } from "react";
import { WidgetError } from "../markdown/states";
import { ChainContext } from "./conditional-context";
import type { ElseProps } from "./types";

/**
 * The `<Else>` MDX widget — the branch a `<Conditional>` shows when every
 * count before it found no rows. It asks no question of its own, so it never
 * hides the match of an earlier branch, and an earlier branch still
 * counting holds it back. Mounted outside `<Conditional>` it reports the
 * misuse inline.
 *
 * @example
 * <Conditional><If data="orders">rows</If><Else>no rows</Else></Conditional>
 */
export function Else({
  children,
  branchIndex,
}: ElseProps): ReactElement | null {
  const chain = useContext(ChainContext);
  if (chain === undefined || branchIndex === undefined) {
    return (
      <WidgetError
        name="Else"
        message="must be a direct child of <Conditional>"
      />
    );
  }
  const active =
    chain.resolution.kind === "matched" &&
    chain.resolution.index === branchIndex;
  return active ? <>{children}</> : null;
}
