/**
 * The `@base-ui/react` Tabs wrap site — dependency-cruiser keeps the
 * headless primitive library behind `src/web/src/components/` so widget
 * code never imports the package directly and the library stays
 * swappable. Exported as `BaseTabs` so it never reads as the styled
 * widget of the same name; used as a namespace
 * (`BaseTabs.Root`/`List`/`Tab`/`Indicator`/`Panel`), with widget-specific
 * styling at the use site.
 */
export { Tabs as BaseTabs } from "@base-ui/react/tabs";
