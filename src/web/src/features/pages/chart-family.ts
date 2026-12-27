/**
 * The lazy chart family: every chart widget re-exported from one module so a
 * route that draws any chart fetches one shared chunk instead of one chunk per
 * widget kind. Prose and chart-free routes never import this module.
 *
 * @example
 * const { BarChart } = await import("./chart-family");
 */
export { AreaChart } from "../widgets/charts/area-chart";
export { BarChart } from "../widgets/charts/bar-chart";
export { CalendarHeatmap } from "../widgets/charts/calendar-heatmap";
export { CandlestickChart } from "../widgets/charts/candlestick-chart";
export { ComboChart } from "../widgets/charts/combo-chart";
export { FunnelChart } from "../widgets/charts/funnel-chart";
export { Heatmap } from "../widgets/charts/heatmap-chart";
export { Histogram } from "../widgets/charts/histogram-chart";
export { LineChart } from "../widgets/charts/line-chart";
export { MapWidget } from "../widgets/charts/map";
export { PieChart } from "../widgets/charts/pie-chart";
export { PolarChart } from "../widgets/charts/polar-chart";
export { RadarChart } from "../widgets/charts/radar-chart";
export { SankeyChart } from "../widgets/charts/sankey-chart";
export { ScatterChart } from "../widgets/charts/scatter-chart";
export { Treemap } from "../widgets/charts/treemap";
export { WaterfallChart } from "../widgets/charts/waterfall-chart";
