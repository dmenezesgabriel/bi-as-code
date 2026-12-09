/**
 * The `@base-ui/react` Accordion wrap site — dependency-cruiser keeps the
 * headless primitive library behind `src/web/src/components/` so widget
 * code never imports the package directly and the library stays
 * swappable. Exported as `BaseAccordion` so it never reads as the styled
 * widget of the same name; used as a namespace
 * (`BaseAccordion.Root`/`Item`/`Header`/`Trigger`/`Panel`), with
 * widget-specific styling at the use site.
 */
export { Accordion as BaseAccordion } from "@base-ui/react/accordion";
