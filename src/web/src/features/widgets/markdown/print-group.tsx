import type { ReactElement } from "react";
import { cn } from "../../../lib/cn";
import type { PrintGroupProps } from "./types";

/**
 * The `<PrintGroup>` MDX widget — children stay on one sheet, and `hide`
 * keeps the whole group off paper. Use it to bind a heading to the block it
 * introduces, or to leave an interactive panel out of a PDF while the page
 * keeps it on screen. On screen it draws nothing of its own, so a group
 * without `hide` changes no layout.
 *
 * @example
 * <PrintGroup><BarChart data="orders" x="region" y="revenue" /><Note>…</Note></PrintGroup>
 * <PrintGroup hide><Table data="raw" /></PrintGroup>
 */
export function PrintGroup({
  hide = false,
  children,
}: PrintGroupProps): ReactElement {
  return (
    <div className={cn("break-inside-avoid", hide && "print:hidden")}>
      {children}
    </div>
  );
}
