import type { ReactElement } from "react";

/**
 * The `<PageBreak>` MDX widget — the next block starts on a new sheet.
 * `break-after: page` is a paged-media property, so on screen the widget
 * draws nothing and takes no line; a page without a print dialog is
 * unchanged by it.
 *
 * @example
 * <PageBreak />
 */
export function PageBreak(): ReactElement {
  return <div data-page-break="" aria-hidden className="break-after-page" />;
}
