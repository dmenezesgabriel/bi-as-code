/**
 * The `@base-ui/react` Slider wrap site — dependency-cruiser keeps the
 * headless primitive library behind `src/web/src/components/` so widget
 * code never imports the package directly and the library stays
 * swappable. Exported as `BaseSlider` so it never reads as the styled
 * widget of the same name; used as a namespace
 * (`BaseSlider.Root`/`Label`/`Value`/`Control`/`Track`/`Thumb`/
 * `Indicator`), with widget-specific styling at the use site.
 */
export { Slider as BaseSlider } from "@base-ui/react/slider";
