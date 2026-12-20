import * as echarts from "echarts/core";
import type { EChartsType } from "echarts/core";
import {
  BarChart,
  CandlestickChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  LineChart,
  MapChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  TreemapChart,
} from "echarts/charts";
import {
  AriaComponent,
  BrushComponent,
  CalendarComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  PolarComponent,
  RadarComponent,
  TimelineComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer, SVGRenderer } from "echarts/renderers";
import { useEffect, useRef, type ReactElement } from "react";
import { cn } from "../../../lib/cn";
import { useThemeMode } from "../../chrome/theme-mode";
import { DEFAULT_CHART_HEIGHT } from "./chart-height";
import { fitCategoryAxisLabels } from "./fit-category-axis-labels";
import { fitTimeAxisLabels } from "./fit-time-axis-labels";
import { chartTheme } from "./theme";
import { useChartTokens } from "./use-chart-tokens";
import { chartOptionForPaper } from "./paper-option";
import type {
  ChartBrushEndParams,
  ChartBrushSelectedParams,
  ChartClickParams,
  ChartTokens,
  ChartLegendSelectParams,
  ChartOption,
  ChartRenderer,
  EChartHostElement,
  EChartProps,
} from "./types";

// Modular registration — importing 'echarts/core' + the pieces we use keeps
// the bundle to what cartesian charts need instead of the full engine.
echarts.use([
  BarChart,
  CandlestickChart,
  CustomChart,
  MapChart,
  LineChart,
  ScatterChart,
  HeatmapChart,
  PieChart,
  FunnelChart,
  TreemapChart,
  SankeyChart,
  RadarChart,
  GeoComponent,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  AriaComponent,
  LabelLayout,
  VisualMapComponent,
  CalendarComponent,
  BrushComponent,
  // ECharts' `media` queries ride the option manager the timeline component
  // registers, so a responsive option is unbuildable without it.
  TimelineComponent,
  RadarComponent,
  PolarComponent,
  ToolboxComponent,
  CanvasRenderer,
  SVGRenderer,
]);

/**
 * Mounts an echarts instance on a host that has a real box: the ready
 * listener attaches before `setOption` because init's own empty paint can
 * emit `finished` first, which would mark a host that carries no data.
 *
 * @example
 * el.echartsInstance = mountChart(el, option, tokens, "canvas");
 */
function mountChart(
  el: EChartHostElement,
  option: ChartOption,
  tokens: ChartTokens,
  renderer: ChartRenderer,
  eventsRef: { readonly current: EChartProps["events"] },
): EChartsType {
  const instance = echarts.init(el, chartTheme(tokens), { renderer });
  instance.on("finished", () => el.setAttribute("data-echarts-ready", ""));
  // The ref delegates to the latest `events` prop so a handler that changes
  // identity between renders never resubscribes, and a re-init (theme flip)
  // rewires against the same delegate.
  instance.on("click", (params) =>
    eventsRef.current?.click?.(params as ChartClickParams),
  );
  instance.on("brushSelected", (params) =>
    eventsRef.current?.brushSelected?.(params as ChartBrushSelectedParams),
  );
  instance.on("brushEnd", (params) =>
    eventsRef.current?.brushEnd?.(params as ChartBrushEndParams),
  );
  instance.on("legendselectchanged", (params) =>
    eventsRef.current?.legendSelectChanged?.(params as ChartLegendSelectParams),
  );
  applyOption(instance, option, eventsRef);
  return instance;
}

/**
 * Replaces the instance's option wholesale (`notMerge` — a removed series
 * never lingers), fits the time and category axis labels to the laid-out
 * width, then tells the widget the option landed.
 */
function applyOption(
  instance: EChartsType,
  option: ChartOption,
  eventsRef: { readonly current: EChartProps["events"] },
): void {
  instance.setOption(option, { notMerge: true });
  fitTimeAxisLabels(instance);
  fitCategoryAxisLabels(instance);
  eventsRef.current?.optionApplied?.(instance);
}

/**
 * Re-lays the chart out at its host's current box and refits the time and
 * category axis labels to that width.
 */
function refitChart(chart: EChartsType): void {
  chart.resize();
  fitTimeAxisLabels(chart);
  fitCategoryAxisLabels(chart);
}

/**
 * Runs `mark` once the document's font set settles: a canvas paints the face
 * it has when it draws, so a chart that renders before the self-hosted font
 * lands keeps the fallback glyphs until something re-lays it out. jsdom has
 * no font loading API and passes no callback.
 */
function whenFontsSettle(mark: () => void): void {
  const fonts = "fonts" in document ? document.fonts : undefined;
  void fonts?.ready.then(mark);
}

/**
 * The echarts engine boundary: mounts an instance on a sized div, applies
 * `option` on every change (`notMerge` — the option is rebuilt wholesale so
 * a removed series never lingers), resizes with the container via
 * ResizeObserver, and disposes on unmount. A host mounted inside a
 * `display:none` subtree (an inactive tab panel, a `hidden=until-found`
 * accordion body) has no box: init there warns and paints at 0×0, so init
 * defers to the first ResizeObserver report of a real box. jsdom has no
 * `checkVisibility`, so the deferral never engages under unit tests.
 * A mode flip re-reads the theme tokens and re-inits with them — `setTheme`
 * swaps are subtler than a recreate and theme toggles are rare user actions.
 * A host that first gets a box during a print — a tab panel the print
 * unfurled — draws without its entry animation: the sheet is copied from the
 * first painted frame, so an animated series would print as empty axes.
 * `data-echarts-ready` marks the first finished paint of the applied
 * option — the option is `setOption`'d in the same synchronous block as
 * `init` because init's own empty paint can emit `finished` first, which
 * would mark a host that carries no data. The host exposes
 * `echartsInstance` for tests. The host clips its overflow so a tooltip's
 * leftover box never counts toward the page's scroll width.
 *
 * @example
 * <EChart option={toChartOption(toSeries(rows, spec, "bar"), "bar", props, tokens)} height={320} />
 */
export function EChart({
  option,
  height = DEFAULT_CHART_HEIGHT,
  renderer = "canvas",
  className,
  events,
}: EChartProps): ReactElement {
  const mode = useThemeMode();
  const tokens = useChartTokens();
  const hostRef = useRef<EChartHostElement>(null);
  // The init effect's deps exclude `option` (a changed option must not
  // re-init the engine), so it reads the latest through a ref — synced in
  // an effect declared first, because mutating a ref during render is
  // unsound (React can replay or discard uncommitted render work).
  const optionRef = useRef(option);
  useEffect(() => {
    optionRef.current = option;
  });
  const eventsRef = useRef<EChartProps["events"]>(events);
  useEffect(() => {
    eventsRef.current = events;
  });
  const appliedOption = useRef<ChartOption | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    el.removeAttribute("data-echarts-ready");
    const init = () => {
      const applied = chartOptionForPaper(optionRef.current);
      el.echartsInstance = mountChart(el, applied, tokens, renderer, eventsRef);
      appliedOption.current = applied;
    };
    // display:none hosts (an inactive keepMounted tab panel, a
    // hidden=until-found accordion body) have no box — echarts warns on a
    // 0×0 init, so defer to the first nonzero ResizeObserver report.
    // jsdom has no checkVisibility: the deferral can't engage, unit tests
    // init eagerly.
    const hidden =
      typeof el.checkVisibility === "function" && !el.checkVisibility();
    if (!hidden) init();
    whenFontsSettle(() => {
      const chart = el.echartsInstance;
      if (!chart || chart.isDisposed()) return;
      refitChart(chart);
    });
    const observer = new ResizeObserver(() => {
      const chart = el.echartsInstance;
      if (!chart) {
        if (el.clientWidth > 0 && el.clientHeight > 0) init();
        return;
      }
      if (chart.isDisposed()) return;
      refitChart(chart);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      const chart = el.echartsInstance;
      if (!chart) return;
      chart.off("finished");
      delete el.echartsInstance;
      el.removeAttribute("data-echarts-ready");
      chart.dispose();
    };
  }, [tokens, renderer]);

  useEffect(() => {
    const instance = hostRef.current?.echartsInstance;
    if (!instance || appliedOption.current === option) return;
    appliedOption.current = option;
    applyOption(instance, option, eventsRef);
  }, [option]);

  // echarts@6.1.0 `TooltipHTMLContent.hide` sets only `visibility` and
  // `opacity`: a tooltip shown once keeps its last box inside the host, and
  // after the viewport narrows that box sits past the host's edge. `clip`
  // rather than `hidden` — it contains the box without turning the host
  // into a scroll container.
  return (
    <div
      ref={hostRef}
      className={cn("w-full overflow-clip", className)}
      style={{ height }}
      data-echarts-theme={mode}
    />
  );
}
