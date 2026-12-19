import type { ReactElement } from "react";
import { useState } from "react";
import { Collapsible } from "../../../components/collapsible";
import { ChevronDownIcon } from "../../../components/icons";
import { usePrinting } from "../../chrome/print-mode";
import { useMediaQuery } from "../../chrome/use-media-query";
import { WidgetError } from "./states";
import type { DetailsProps } from "./types";

// "Mobile" resolves against the `md` breakpoint: below 768px a reader is on
// a phone-class viewport.
const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

/**
 * The `<Details>` MDX widget — a titled disclosure section: a chevron-led
 * trigger toggles a collapsible panel of prose or widgets. `open` starts it
 * expanded; `openMobile` overrides `open` on mobile viewports. Both feed
 * `defaultOpen`, which the primitive reads only at mount, so crossing the
 * breakpoint later does not override the reader's own toggle. A missing or
 * empty `title` renders an inline alert rather than an unlabeled button.
 * On paper the panel is open whatever the reader left it as: a collapsed
 * panel holds content the sheet would otherwise drop silently.
 *
 * @example
 * <Details title="Metric definitions">…</Details>
 * <Details title="Advanced" openMobile>…</Details>
 */
export function Details({
  title,
  open,
  openMobile,
  children,
}: DetailsProps): ReactElement {
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const printing = usePrinting();
  // Frozen at the first render: the mount-time resolution semantic means a
  // later breakpoint crossing must not touch the reader's own choice.
  const [defaultOpen] = useState(
    () => (isMobile ? (openMobile ?? open) : open) ?? false,
  );
  const [openByReader, setOpenByReader] = useState(defaultOpen);
  if (title === undefined || title === "") {
    return <WidgetError name="Details" message='requires a "title" prop' />;
  }
  return (
    <Collapsible.Root
      open={printing || openByReader}
      onOpenChange={(next) => {
        if (!printing) setOpenByReader(next);
      }}
      className="flex flex-col"
    >
      <Collapsible.Trigger className="group flex min-h-6 max-w-full cursor-pointer items-center gap-0.5 text-left text-sm text-label hover:text-foreground">
        <ChevronDownIcon
          data-print-hide=""
          className="shrink-0 -rotate-90 transition-transform group-data-panel-open:rotate-0"
        />
        <span className="min-w-0 truncate">{title}</span>
      </Collapsible.Trigger>
      <Collapsible.Panel className="h-[var(--collapsible-panel-height)] overflow-hidden transition-[height] data-ending-style:h-0 data-starting-style:h-0">
        <div className="pt-1 pl-4.5 text-sm">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
