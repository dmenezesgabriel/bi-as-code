import * as echarts from "echarts/core";
import { HeatmapChart } from "echarts/charts";
import {
  CalendarComponent,
  TimelineComponent,
  VisualMapComponent,
} from "echarts/components";

// Loaded on demand by a calendar heatmap's EChart host. ECharts' `media`
// queries ride the option manager the timeline component registers.
echarts.use([
  HeatmapChart,
  CalendarComponent,
  TimelineComponent,
  VisualMapComponent,
]);
