import * as echarts from "echarts/core";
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

// Modular registration — importing 'echarts/core' + the pieces we use keeps
// the bundle to what the page's charts need instead of the full engine. The
// exported widget build swaps this module for register-exported-charts.ts,
// registering only the exportable families.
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
