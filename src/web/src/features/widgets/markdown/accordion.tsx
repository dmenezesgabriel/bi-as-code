import { useState, type ReactElement, type ReactNode } from "react";
import { BaseAccordion as AccordionPrimitive } from "../../../components/accordion";
import { cardSurface } from "../../../components/card-surface";
import { ChevronDownIcon } from "../../../components/icons";
import { cn } from "../../../lib/cn";
import { usePrinting } from "../../chrome/print-mode";
import { NoCardScope } from "../card/card-scope";
import { requireItemChildren } from "./collect-children";
import { WidgetError } from "./states";
import type {
  AccordionItemProps,
  AccordionProps,
  AccordionVariant,
} from "./types";

// `card` and `well` are the card surface's two faces; the padding and the
// rows between items are the accordion's own. Token names are shadcn's
// (accent, card, card-border), shared with the Tabs variants.
const VARIANTS: Record<AccordionVariant, string> = {
  default: "",
  well: cardSurface("well", "px-4 py-2"),
  card: cardSurface("card", "px-4 py-2"),
};

/**
 * The `<Accordion>` MDX widget — a stack of titled disclosure items.
 * Items open independently by default; `single` limits expansion to one
 * at a time (closing the open item when another opens). `open` on an
 * `<AccordionItem>` starts it expanded — under `single` only the first
 * `open` item wins. Closed panels stay mounted with `hidden=until-found`
 * so browser find-in-page still reaches them. Children must be
 * `<AccordionItem>` elements — anything else renders an inline alert.
 *
 * @example
 * <Accordion single>
 *   <AccordionItem title="Methodology">…</AccordionItem>
 *   <AccordionItem title="Data quality" open>…</AccordionItem>
 * </Accordion>
 */
export function Accordion({
  variant = "default",
  single = false,
  children,
}: AccordionProps): ReactElement {
  if (VARIANTS[variant] === undefined) {
    return (
      <WidgetError
        name="Accordion"
        message={`variant="${String(variant)}" is not one of ${Object.keys(VARIANTS).join(", ")}`}
      />
    );
  }
  const items = requireItemChildren<AccordionItemProps>(
    children,
    AccordionItem,
    "AccordionItem",
    "title",
  );
  if (typeof items === "string") {
    return <WidgetError name="Accordion" message={items} />;
  }
  return <OpenAccordion variant={variant} single={single} items={items} />;
}

/** The validated accordion: hooks live here, past the error returns above. */
function OpenAccordion({
  variant,
  single,
  items,
}: {
  variant: AccordionVariant;
  single: boolean;
  items: readonly ReactElement<AccordionItemProps>[];
}): ReactElement {
  const printing = usePrinting();
  // Evidence seeds single mode with only the first `open` item; base-ui
  // would start every defaultValue entry expanded until the next toggle.
  const openValues = items.flatMap((item, i) =>
    item.props.open ? [String(i)] : [],
  );
  const allValues = items.map((_, i) => String(i));
  const [opened, setOpened] = useState<string[]>(
    single ? openValues.slice(0, 1) : openValues,
  );
  return (
    <AccordionPrimitive.Root
      data-slot="accordion-root"
      className={cn("w-full", VARIANTS[variant])}
      // Paper opens every item, so a single-mode accordion prints all of
      // them too; `hiddenUntilFound` keeps a closed panel searchable.
      multiple={printing || !single}
      hiddenUntilFound
      value={printing ? allValues : opened}
      onValueChange={(next) => {
        if (printing) return;
        setOpened(Array.isArray(next) ? next : [next]);
      }}
    >
      {items.map((item, i) => (
        <AccordionPrimitive.Item
          key={item.key}
          value={String(i)}
          className="border-b border-border last:border-b-0"
        >
          {/* data-slot marks the h3 as widget chrome so collectTocHeadings
              skips it — accordion titles are disclosure labels, not
              document sections. */}
          <AccordionPrimitive.Header
            data-slot="accordion-header"
            className="flex"
          >
            <AccordionPrimitive.Trigger className="group flex flex-1 cursor-pointer items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-colors hover:underline">
              <span>{item.props.title}</span>
              <ChevronDownIcon
                data-print-hide=""
                className="shrink-0 translate-y-0.5 text-muted-foreground-faded transition-transform group-data-panel-open:rotate-180"
              />
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Panel
            className={cn(
              "h-[var(--accordion-panel-height)] overflow-hidden transition-[height] data-ending-style:h-0 data-starting-style:h-0",
              variant !== "default" && "pb-3",
            )}
          >
            <div className="pb-4 text-sm">
              <PanelCardScope boxed={variant !== "default"}>
                {item.props.children}
              </PanelCardScope>
            </div>
          </AccordionPrimitive.Panel>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}

/**
 * A `well` or `card` accordion draws its own box, so on a carded page the
 * widgets in its panels are already on a card and get none; a `default`
 * accordion draws no box, so its widgets keep theirs.
 */
function PanelCardScope({
  boxed,
  children,
}: {
  boxed: boolean;
  children: ReactNode;
}): ReactElement {
  return boxed ? <NoCardScope>{children}</NoCardScope> : <>{children}</>;
}

/**
 * The `<AccordionItem>` MDX widget — a data carrier whose props
 * `<Accordion>` reads through child inspection; rendered anywhere else it
 * reports the misuse inline instead of mounting an orphaned panel.
 *
 * @example
 * <Accordion><AccordionItem title="Methodology">…</AccordionItem></Accordion>
 */
export function AccordionItem(_props: AccordionItemProps): ReactElement {
  return (
    <WidgetError
      name="AccordionItem"
      message="must be a direct child of <Accordion>"
    />
  );
}
