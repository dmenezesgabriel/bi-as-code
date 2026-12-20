import type { ChartOption } from "./types";

/**
 * The option a chart paints while the page is laid out for paper: the same
 * option without its entry animation. A print copies the first painted frame,
 * and an animated series is empty in that frame — the axes print, the data
 * does not. Read off the root attribute, not React state, because a chart
 * initialising for the print does so from a ResizeObserver report, outside
 * the commit that set the state.
 *
 * @example
 * mountChart(el, chartOptionForPaper(option), tokens, "canvas", events);
 */
export function chartOptionForPaper(option: ChartOption): ChartOption {
  if (!document.documentElement.hasAttribute("data-printing")) return option;
  return { ...option, animation: false };
}
