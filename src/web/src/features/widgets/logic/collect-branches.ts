import { isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { Else } from "./else-branches";
import { ElseIf, If } from "./if";
import { nonBlankChildren } from "../markdown/collect-children";
import type { BranchTag } from "./conditional-chain";
import type { BranchProps } from "./types";

/** One child of `<Conditional>`, with the tag that decides how it behaves. */
export interface BranchChild {
  readonly tag: BranchTag;
  readonly element: ReactElement<BranchProps>;
}

/**
 * The branches a `<Conditional>` was given, in source order — the chain's
 * source order is the order the author wrote, so it comes from the children
 * array rather than from which branch manages to mount first. A child that
 * is not a branch, a chain that does not open with `<If>`, or an `<Else>`
 * that is not the last single one returns the message the container renders
 * inline.
 *
 * @example
 * const branches = collectBranches(children);
 * if (typeof branches === "string") return <WidgetError name="Conditional" message={branches} />;
 */
export function collectBranches(children: ReactNode): BranchChild[] | string {
  const elements = nonBlankChildren(children);
  if (elements.length === 0) return "requires at least one <If> child";
  const branches = elements.map(asBranch);
  if (branches.some((branch) => branch === undefined)) {
    return "only accepts <If>, <ElseIf> and <Else> children";
  }
  const collected = branches as BranchChild[];
  const tags = collected.map((branch) => branch.tag);
  if (tags[0] !== "If") return "starts with <If>";
  const elseCount = tags.filter((tag) => tag === "Else").length;
  if (elseCount > 1 || (elseCount === 1 && tags.at(-1) !== "Else")) {
    return "accepts at most one <Else>, and it last";
  }
  return collected;
}

/** The branch a child declares, or `undefined` for anything else. */
function asBranch(child: ReactNode): BranchChild | undefined {
  if (!isValidElement<BranchProps>(child)) return undefined;
  const tag = tagOf(child);
  if (tag === undefined) return undefined;
  return { tag, element: child };
}

/** `<If>`, `<ElseIf>` or `<Else>`, by the component the child is. */
function tagOf(child: ReactElement<BranchProps>): BranchTag | undefined {
  if (child.type === If) return "If";
  if (child.type === ElseIf) return "ElseIf";
  if (child.type === Else) return "Else";
  return undefined;
}
