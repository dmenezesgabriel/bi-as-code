import * as echarts from "echarts/core";
import { BarChart, LineChart, ScatterChart } from "echarts/charts";
import {
  AriaComponent,
  BrushComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  ToolboxComponent,
  TooltipComponent,
} from "echarts/components";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";

// The base registration every chart host starts with: the cartesian families
// (bar, line/area, scatter), the shared components and the canvas renderer.
// Specialty families and the SVG renderer load on demand through
// `chart-registration.ts` so a cartesian-only page never fetches them. The
// exported widget build swaps this module for register-exported-charts.ts,
// registering only the exportable families.
echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  AriaComponent,
  LabelLayout,
  BrushComponent,
  // BRUSH_OPTION includes a hidden toolbox key, and ECharts' `media` queries
  // for calendar charts ride the option manager the timeline component
  // registers (the calendar's own on-demand registration adds that one).
  ToolboxComponent,
  CanvasRenderer,
]);
